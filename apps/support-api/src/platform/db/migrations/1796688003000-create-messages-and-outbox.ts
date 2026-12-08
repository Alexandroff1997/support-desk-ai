import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMessagesAndOutbox1796688003000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE support.tickets
        ADD COLUMN last_message_seq integer NOT NULL DEFAULT 0 CHECK (last_message_seq >= 0);

      CREATE TABLE support.messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        ticket_id uuid NOT NULL REFERENCES support.tickets(id),
        author_id uuid NOT NULL REFERENCES support.users(id),
        author_role text NOT NULL CHECK (author_role IN ('customer', 'agent')),
        client_message_id uuid NOT NULL,
        seq integer NOT NULL CHECK (seq > 0),
        text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 4000),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        UNIQUE (ticket_id, seq),
        UNIQUE (ticket_id, author_id, client_message_id)
      );

      CREATE TABLE support.outbox (
        event_id uuid PRIMARY KEY,
        topic text NOT NULL,
        event_key uuid NOT NULL,
        payload jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        published_at timestamptz
      );
      CREATE INDEX outbox_pending_idx ON support.outbox (created_at, event_id)
        WHERE published_at IS NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE support.outbox;
      DROP TABLE support.messages;
      ALTER TABLE support.tickets DROP COLUMN last_message_seq;
    `);
  }
}
