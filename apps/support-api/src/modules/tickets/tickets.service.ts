import { EventEmitter } from 'node:events';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  type CategoryListResponse,
  categoryListResponseSchema,
  type CreateTicketRequest,
  type OrderListResponse,
  orderListResponseSchema,
  type Ticket,
  type TicketListQuery,
  type TicketListResponse,
  type TicketResolutionRequest,
  type TicketSummary,
  ticketListResponseSchema,
  ticketSchema,
  type User,
} from '@support-desk/contracts';
import { PgService } from '../../platform/db/pg.service';
import { RedisService } from '../../platform/redis/redis.service';

type TicketRow = {
  id: string;
  customer_id: string;
  assignee_id: string | null;
  category_id: string | null;
  order_number: number | null;
  subject: string;
  description?: string;
  status: Ticket['status'];
  created_at: Date | string;
  updated_at: Date | string;
};

type CategoryRow = { id: string; name: string };
type OrderRow = { number: number; created_at: Date | string };

const ticketColumns = `
  id,
  customer_id,
  assignee_id,
  category_id,
  order_number,
  subject,
  description,
  status,
  created_at,
  updated_at
`;
const summaryColumns = `
  id,
  customer_id,
  assignee_id,
  category_id,
  order_number,
  subject,
  status,
  created_at,
  updated_at
`;
const resolutionTransitions = {
  answer: {
    role: 'agent',
    ownerColumn: 'assignee_id',
    from: 'in_progress',
    to: 'resolved',
  },
  confirm: {
    role: 'customer',
    ownerColumn: 'customer_id',
    from: 'resolved',
    to: 'closed',
  },
  continue: {
    role: 'customer',
    ownerColumn: 'customer_id',
    from: 'resolved',
    to: 'in_progress',
  },
} as const;

const resolutionSweepIntervalMs = 5_000;

const categoriesCacheKey = 'support:categories:v1';
const categoriesCacheTtlSeconds = 60;
const redisDeadlineMs = 250;

function toTicket(row: TicketRow): Ticket {
  return ticketSchema.parse({
    ...toSummary(row),
    description: row.description,
  });
}

function toSummary(row: TicketRow): TicketSummary {
  return {
    id: row.id,
    customerId: row.customer_id,
    assigneeId: row.assignee_id,
    categoryId: row.category_id,
    orderNumber: row.order_number,
    subject: row.subject,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function notFound(): NotFoundException {
  return new NotFoundException();
}

function invalidCursor(): BadRequestException {
  return new BadRequestException({
    code: 'INVALID_CURSOR',
    message: 'Cursor is invalid for this ticket list',
  });
}

@Injectable()
export class TicketsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TicketsService.name);
  private resolutionTimer?: NodeJS.Timeout;
  private expirationInFlight?: Promise<void>;
  private readonly statusEvents = new EventEmitter();
  constructor(
    private readonly pg: PgService,
    private readonly redis: RedisService,
  ) {}

  onApplicationBootstrap(): void {
    const sweep = () => {
      if (this.expirationInFlight) return;
      this.expirationInFlight = this.closeExpiredResolutions()
        .catch(() => this.logger.warn('Could not close expired ticket resolutions'))
        .finally(() => { this.expirationInFlight = undefined; });
    };
    this.resolutionTimer = setInterval(sweep, resolutionSweepIntervalMs).unref();
    sweep();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.resolutionTimer);
    await this.expirationInFlight;
  }

  async create(user: User, request: CreateTicketRequest): Promise<Ticket> {
    if (user.role !== 'customer') throw new ForbiddenException();
    const dataSource = await this.pg.getDataSource();
    const categoryId = request.categoryId ?? null;
    const orderNumber = request.orderNumber ?? null;

    const values = [
      user.id,
      categoryId,
      orderNumber,
      request.subject,
      request.description,
    ];
    if (request.clientRequestId) {
      let rows: TicketRow[];
      try {
        rows = await dataSource.query<TicketRow[]>(
          `INSERT INTO support.tickets AS existing
             (customer_id, category_id, order_number, subject, description, client_request_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (customer_id, client_request_id)
             WHERE client_request_id IS NOT NULL
           DO UPDATE SET client_request_id = EXCLUDED.client_request_id
             WHERE existing.category_id IS NOT DISTINCT FROM EXCLUDED.category_id
               AND existing.order_number IS NOT DISTINCT FROM EXCLUDED.order_number
               AND existing.subject IS NOT DISTINCT FROM EXCLUDED.subject
               AND existing.description IS NOT DISTINCT FROM EXCLUDED.description
           RETURNING ${ticketColumns}`,
          [...values, request.clientRequestId],
        );
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === '23503'
        ) {
          throw notFound();
        }
        throw error;
      }
      if (!rows.length) {
        throw new ConflictException({
          code: 'CONFLICT',
          message: 'Client request ID was already used with different ticket data',
        });
      }
      return toTicket(rows[0]);
    }

    if (categoryId) {
      const rows = await dataSource.query<{ id: string }[]>(
        'SELECT id FROM support.categories WHERE id = $1',
        [categoryId],
      );
      if (!rows.length) throw notFound();
    }

    if (orderNumber !== null) {
      const rows = await dataSource.query<{ number: number }[]>(
        'SELECT number FROM support.orders WHERE number = $1 AND customer_id = $2',
        [orderNumber, user.id],
      );
      if (!rows.length) throw notFound();
    }

    const rows = await dataSource.query<TicketRow[]>(
      `INSERT INTO support.tickets
         (customer_id, category_id, order_number, subject, description)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${ticketColumns}`,
      values,
    );
    return toTicket(rows[0]);
  }

  async list(
    user: User,
    scope: 'all' | 'mine' | 'queue',
    query: TicketListQuery,
  ): Promise<TicketListResponse> {
    const dataSource = await this.pg.getDataSource();
    const predicates: string[] = [];
    const parameters: unknown[] = [];
    const add = (value: unknown): string => {
      parameters.push(value);
      return `$${parameters.length}`;
    };

    if (scope === 'queue') {
      this.requireAgent(user);
      predicates.push("status = 'open' AND assignee_id IS NULL");
    } else if (user.role === 'customer') {
      predicates.push(`customer_id = ${add(user.id)}`);
    } else if (scope === 'mine') {
      predicates.push(`assignee_id = ${add(user.id)}`);
    }

    if (query.status) predicates.push(`status = ${add(query.status)}`);

    if (query.cursor) {
      const cursorParam = add(query.cursor);
      const anchors = await dataSource.query<{ created_at: Date | string }[]>(
        `SELECT created_at
           FROM support.tickets
          WHERE id = ${cursorParam}
            ${predicates.length ? `AND ${predicates.join(' AND ')}` : ''}`,
        parameters,
      );
      if (!anchors.length) throw invalidCursor();
      predicates.push(
        `(created_at, id) < ((SELECT created_at FROM support.tickets WHERE id = ${cursorParam}), ${cursorParam})`,
      );
    }

    const limitParam = add(query.limit + 1);
    const rows = await dataSource.query<TicketRow[]>(
      `SELECT ${summaryColumns}
         FROM support.tickets
        ${predicates.length ? `WHERE ${predicates.join(' AND ')}` : ''}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limitParam}`,
      parameters,
    );
    const hasMore = rows.length > query.limit;
    const items = rows.slice(0, query.limit).map(toSummary);
    const response = {
      items,
      nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
    };
    return ticketListResponseSchema.parse(response);
  }

  async get(user: User, ticketId: string): Promise<Ticket> {
    const dataSource = await this.pg.getDataSource();
    const rows = await dataSource.query<TicketRow[]>(
      `SELECT ${ticketColumns} FROM support.tickets WHERE id = $1`,
      [ticketId],
    );
    const row = rows[0];
    if (!row || (user.role === 'customer' && row.customer_id !== user.id)) {
      throw notFound();
    }
    return toTicket(row);
  }

  onStatusChanged(listener: (ticketId: string) => void): () => void {
    this.statusEvents.on('changed', listener);
    return () => { this.statusEvents.off('changed', listener); };
  }

  async claim(user: User, ticketId: string): Promise<Ticket> {
    this.requireAgent(user);
    const dataSource = await this.pg.getDataSource();
    const rows = await dataSource.query<TicketRow[]>(
      `WITH claimed AS (
         UPDATE support.tickets
            SET assignee_id = $2,
                status = 'in_progress',
                updated_at = clock_timestamp()
          WHERE id = $1 AND assignee_id IS NULL AND status = 'open'
          RETURNING ${ticketColumns}
       )
       SELECT * FROM claimed`,
      [ticketId, user.id],
    );
    const row = rows[0];
    if (row) return this.publishStatusChange(row);
    const ticket = await this.get(user, ticketId);
    if (ticket.assigneeId !== user.id || ticket.status !== 'in_progress') {
      throw new ConflictException();
    }
    return ticket;
  }

  async updateResolution(
    user: User,
    ticketId: string,
    action: TicketResolutionRequest['action'],
  ): Promise<Ticket> {
    const { role, ownerColumn, from, to } = resolutionTransitions[action];
    if (user.role !== role) throw new ForbiddenException();

    const dataSource = await this.pg.getDataSource();
    const [row] = await dataSource.query<TicketRow[]>(
      `WITH updated AS (
         UPDATE support.tickets
            SET status = $4,
                updated_at = statement_timestamp(),
                resolution_due_at = CASE WHEN $4 = 'resolved'
                  THEN statement_timestamp() + interval '2 minutes'
                END
          WHERE id = $1 AND ${ownerColumn} = $2 AND status = $3
            AND ($4 <> 'in_progress' OR resolution_due_at > clock_timestamp())
          RETURNING ${ticketColumns}
       )
       SELECT * FROM updated`,
      [ticketId, user.id, from, to],
    );
    if (row) return this.publishStatusChange(row);

    const ticket = await this.get(user, ticketId);
    if (role === 'agent' && ticket.assigneeId !== user.id) {
      throw new ForbiddenException();
    }
    if (ticket.status !== to) throw new ConflictException();
    return ticket;
  }

  async close(user: User, ticketId: string): Promise<Ticket> {
    this.requireAgent(user);
    const dataSource = await this.pg.getDataSource();
    const rows = await dataSource.query<TicketRow[]>(
      `WITH closed AS (
         UPDATE support.tickets
            SET status = 'closed', resolution_due_at = NULL, updated_at = clock_timestamp()
          WHERE id = $1 AND assignee_id = $2 AND status <> 'closed'
          RETURNING ${ticketColumns}
       )
       SELECT * FROM closed`,
      [ticketId, user.id],
    );
    const row = rows[0];
    if (row) return this.publishStatusChange(row);
    const ticket = await this.get(user, ticketId);
    if (ticket.assigneeId !== user.id) throw new ForbiddenException();
    if (ticket.status !== 'closed') throw new ConflictException();
    return ticket;
  }

  async categories(): Promise<CategoryListResponse> {
    const client = this.redis.client;
    if (client?.isReady) {
      const cached = await this.withRedisDeadline(() =>
        client.get(categoriesCacheKey),
      );
      if (cached) {
        try {
          return categoryListResponseSchema.parse(JSON.parse(cached));
        } catch {
          // Ignore stale or malformed cache values and read from PostgreSQL.
        }
      }
    }

    const dataSource = await this.pg.getDataSource();
    const rows = await dataSource.query<CategoryRow[]>(
      'SELECT id, name FROM support.categories ORDER BY name, id',
    );
    const response = categoryListResponseSchema.parse({ items: rows });
    if (client?.isReady) {
      await this.withRedisDeadline(() =>
        client.set(categoriesCacheKey, JSON.stringify(response), {
          EX: categoriesCacheTtlSeconds,
        }),
      );
    }
    return response;
  }

  async orders(user: User): Promise<OrderListResponse> {
    if (user.role !== 'customer') throw new ForbiddenException();
    const dataSource = await this.pg.getDataSource();
    const rows = await dataSource.query<OrderRow[]>(
      `SELECT number, created_at
         FROM support.orders
        WHERE customer_id = $1
        ORDER BY created_at DESC, number DESC`,
      [user.id],
    );
    return orderListResponseSchema.parse({
      items: rows.map((row) => ({
        number: row.number,
        createdAt: new Date(row.created_at).toISOString(),
      })),
    });
  }

  private async closeExpiredResolutions(): Promise<void> {
    const dataSource = await this.pg.getDataSource();
    const expired = await dataSource.query<{ id: string }[]>(
      `WITH expired AS (
         SELECT id FROM support.tickets
          WHERE status = 'resolved' AND resolution_due_at <= statement_timestamp()
          ORDER BY resolution_due_at
          LIMIT 100
          FOR UPDATE SKIP LOCKED
       ), closed AS (
         UPDATE support.tickets AS ticket
            SET status = 'closed', resolution_due_at = NULL, updated_at = clock_timestamp()
           FROM expired
          WHERE ticket.id = expired.id
          RETURNING ticket.id
       )
       SELECT id FROM closed`,
    );
    for (const ticket of expired) this.statusEvents.emit('changed', ticket.id);
  }

  private publishStatusChange(row: TicketRow): Ticket {
    const ticket = toTicket(row);
    this.statusEvents.emit('changed', ticket.id);
    return ticket;
  }

  private requireAgent(user: User): void {
    if (user.role !== 'agent') throw new ForbiddenException();
  }

  private async withRedisDeadline<T>(
    operation: () => Promise<T>,
  ): Promise<T | null> {
    const client = this.redis.client;
    if (!client?.isReady) return null;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), redisDeadlineMs);
        }),
      ]);
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
