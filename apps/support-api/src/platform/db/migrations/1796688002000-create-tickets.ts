import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTickets1796688002000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE support.categories (
        id uuid PRIMARY KEY,
        name text NOT NULL UNIQUE
      );

      CREATE TABLE support.orders (
        number integer PRIMARY KEY CHECK (number > 0),
        customer_id uuid NOT NULL REFERENCES support.users(id),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE (number, customer_id)
      );

      CREATE INDEX orders_customer_created_idx
        ON support.orders (customer_id, created_at DESC, number DESC);

      CREATE TABLE support.tickets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id uuid NOT NULL REFERENCES support.users(id),
        assignee_id uuid REFERENCES support.users(id) ON DELETE SET NULL,
        category_id uuid REFERENCES support.categories(id) ON DELETE SET NULL,
        order_number integer,
        subject varchar(160) NOT NULL,
        description varchar(4000) NOT NULL,
        status text NOT NULL DEFAULT 'open'
          CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY (order_number, customer_id) REFERENCES support.orders(number, customer_id)
          ON DELETE SET NULL (order_number)
      );

      CREATE INDEX tickets_created_idx
        ON support.tickets (created_at DESC, id DESC);
      CREATE INDEX tickets_customer_created_idx
        ON support.tickets (customer_id, created_at DESC, id DESC);
      CREATE INDEX tickets_assignee_created_idx
        ON support.tickets (assignee_id, created_at DESC, id DESC)
        WHERE assignee_id IS NOT NULL;
      CREATE INDEX tickets_queue_created_idx
        ON support.tickets (created_at DESC, id DESC)
        WHERE status = 'open' AND assignee_id IS NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE support.tickets;
      DROP TABLE support.orders;
      DROP TABLE support.categories;
    `);
  }
}
