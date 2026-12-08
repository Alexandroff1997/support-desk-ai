import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDraftProjection1796688004000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE support.kafka_inbox (
        topic text NOT NULL,
        partition integer NOT NULL CHECK (partition >= 0),
        "offset" bigint NOT NULL CHECK ("offset" >= 0),
        event_id uuid UNIQUE,
        rejection_reason text,
        received_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (topic, partition, "offset")
      );

      CREATE TABLE support.ticket_drafts (
        ticket_id uuid PRIMARY KEY REFERENCES support.tickets(id) ON DELETE CASCADE,
        id uuid NOT NULL UNIQUE,
        source_message_id uuid NOT NULL REFERENCES support.messages(id) ON DELETE CASCADE,
        text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 4000),
        occurred_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE support.ticket_drafts;
      DROP TABLE support.kafka_inbox;
    `);
  }
}
