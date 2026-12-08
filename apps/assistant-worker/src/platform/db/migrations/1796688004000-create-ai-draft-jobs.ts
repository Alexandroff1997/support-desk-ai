import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAiDraftJobs1796688004000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE ai.kafka_inbox (
        topic text NOT NULL,
        partition integer NOT NULL CHECK (partition >= 0),
        "offset" bigint NOT NULL CHECK ("offset" >= 0),
        event_id uuid UNIQUE,
        rejection_reason text,
        received_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (topic, partition, "offset")
      );

      CREATE TABLE ai.draft_jobs (
        source_message_id uuid NOT NULL UNIQUE,
        event_id uuid NOT NULL UNIQUE,
        ticket_id uuid NOT NULL,
        payload jsonb NOT NULL,
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE INDEX draft_jobs_pending_created_at_idx
        ON ai.draft_jobs (created_at)
        WHERE status = 'pending';
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE ai.draft_jobs;
      DROP TABLE ai.kafka_inbox;
    `);
  }
}
