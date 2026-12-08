import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  HttpException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  sessionCookieName,
  type LoginRequest,
  type User,
} from '@support-desk/contracts';
import type { DataSource } from 'typeorm';
import type { AppConfig } from '../../config/env.schema';
import { PgService } from '../../platform/db/pg.service';
import { hashPassword, verifyPassword } from './password';

type UserRow = {
  id: string;
  email: string;
  role: User['role'];
  display_name: string | null;
  password_hash?: string;
};

type SessionRow = UserRow & { session_id: string; expires_at: Date };

export interface AuthenticatedSession {
  id: string;
  user: User;
  expiresAt: Date;
}

const dummyHashPromise = hashPassword('support-desk-invalid-account-password');
const sessionLifetimeMs = 24 * 60 * 60 * 1000;

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    displayName: row.display_name,
  };
}

function getCookie(request: {
  headers: Record<string, string | string[] | undefined>;
}): string | undefined {
  const header = request.headers.cookie;
  if (typeof header !== 'string') {
    return undefined;
  }
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (
      separator < 0 ||
      part.slice(0, separator).trim() !== sessionCookieName
    ) {
      continue;
    }
    const value = part.slice(separator + 1).trim();
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
  }
  return undefined;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly sessionEvents = new EventEmitter();
  private nextCleanupAt = 0;

  constructor(
    private readonly pg: PgService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async login(
    credentials: LoginRequest,
    requestIp: string,
  ): Promise<{ user: User; token: string }> {
    const email = credentials.email.toLowerCase();
    const dataSource = await this.pg.getDataSource();
    await this.pruneExpired(dataSource);
    await this.consumeLimit(dataSource, 'ip', requestIp || 'unknown', 60, 10);
    await this.consumeLimit(dataSource, 'email', email, 900, 8);

    const rows = (await dataSource.query(
      `SELECT id, email, role, display_name, password_hash
       FROM support.users
       WHERE email = $1
       LIMIT 1`,
      [email],
    )) as UserRow[];
    const row = rows[0];
    const encodedHash = row?.password_hash ?? (await dummyHashPromise);
    const validPassword = await verifyPassword(
      credentials.password,
      encodedHash,
    );
    if (!row || !validPassword) {
      throw new HttpException(
        { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
        401,
      );
    }

    const rawToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + sessionLifetimeMs);
    await dataSource.query(
      `INSERT INTO support.sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [row.id, digest(rawToken), expiresAt],
    );
    return { user: toUser(row), token: rawToken };
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) {
      return;
    }
    const dataSource = await this.pg.getDataSource();
    const [session] = await dataSource.query<{ id: string }[]>(
      `WITH revoked AS (
         UPDATE support.sessions SET revoked_at = NOW()
         WHERE token_hash = $1 AND revoked_at IS NULL RETURNING id
       ) SELECT id FROM revoked`,
      [digest(rawToken)],
    );
    if (session) this.sessionEvents.emit('revoked', session.id);
  }

  async authenticate(rawToken: string | undefined): Promise<User> {
    return (await this.authenticateSession(rawToken)).user;
  }

  async authenticateSession(
    rawToken: string | undefined,
  ): Promise<AuthenticatedSession> {
    if (!rawToken) {
      throw new UnauthorizedException();
    }
    const dataSource = await this.pg.getDataSource();
    const [session] = await dataSource.query<SessionRow[]>(
      `SELECT u.id, u.email, u.role, u.display_name, s.id AS session_id, s.expires_at
       FROM support.sessions s
       JOIN support.users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()
       LIMIT 1`,
      [digest(rawToken)],
    );
    if (!session) {
      throw new UnauthorizedException();
    }
    return {
      id: session.session_id,
      user: toUser(session),
      expiresAt: session.expires_at,
    };
  }

  onSessionRevoked(listener: (id: string) => void): () => void {
    this.sessionEvents.on('revoked', listener);
    return () => {
      this.sessionEvents.off('revoked', listener);
    };
  }

  cookieOptions() {
    return {
      httpOnly: true,
      path: '/',
      sameSite: 'lax' as const,
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      maxAge: sessionLifetimeMs,
    };
  }

  cookieClearOptions() {
    const { maxAge: _maxAge, ...options } = this.cookieOptions();
    return options;
  }

  getTokenFromRequest(request: {
    headers: Record<string, string | string[] | undefined>;
  }): string | undefined {
    return getCookie(request);
  }

  private async pruneExpired(dataSource: DataSource): Promise<void> {
    const now = Date.now();
    if (now < this.nextCleanupAt) return;
    this.nextCleanupAt = now + 60 * 60 * 1000;
    try {
      await dataSource.query(`
        DELETE FROM support.sessions WHERE expires_at <= now();
        DELETE FROM support.auth_login_limits WHERE window_start <= now() - interval '15 minutes';
      `);
    } catch {
      this.logger.warn('Failed to prune expired sessions and login limits');
    }
  }

  private async consumeLimit(
    dataSource: DataSource,
    scope: 'ip' | 'email',
    value: string,
    windowSeconds: number,
    limit: number,
  ): Promise<void> {
    const keyHash = digest(`${scope}:${value}`);
    const rows = (await dataSource.query(
      `INSERT INTO support.auth_login_limits AS stored
         (scope, key_hash, window_start, attempts)
       VALUES (
         $1,
         $2,
         date_bin(make_interval(secs => $3::double precision), statement_timestamp(), TIMESTAMPTZ 'epoch'),
         1
       )
       ON CONFLICT (scope, key_hash)
       DO UPDATE SET
         attempts = CASE
           WHEN stored.window_start < EXCLUDED.window_start THEN 1
           ELSE LEAST(stored.attempts + 1, $4::integer)
         END,
         window_start = GREATEST(stored.window_start, EXCLUDED.window_start)
       RETURNING attempts`,
      [scope, keyHash, windowSeconds, limit + 1],
    )) as { attempts: number }[];
    if (Number(rows[0]?.attempts) > limit) {
      throw new HttpException(
        { code: 'RATE_LIMITED', message: 'Too many login attempts' },
        429,
      );
    }
  }
}
