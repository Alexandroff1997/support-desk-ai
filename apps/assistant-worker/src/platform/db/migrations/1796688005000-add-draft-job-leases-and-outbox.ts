import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDraftJobLeasesAndOutbox1796688005000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE ai.draft_jobs
        ADD COLUMN attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        ADD COLUMN available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        ADD COLUMN lease_token uuid,
        ADD COLUMN lease_expires_at timestamptz,
        ADD COLUMN failure_code text,
        ADD COLUMN result jsonb;

      CREATE INDEX draft_jobs_claim_idx
        ON ai.draft_jobs (available_at, created_at)
        WHERE status = 'pending';
      CREATE INDEX draft_jobs_expired_lease_idx
        ON ai.draft_jobs (lease_expires_at)
        WHERE status = 'processing';

      CREATE TABLE ai.drafts (
        id uuid PRIMARY KEY,
        source_message_id uuid NOT NULL UNIQUE
          REFERENCES ai.draft_jobs(source_message_id) ON DELETE CASCADE,
        ticket_id uuid NOT NULL,
        text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 4000),
        citations jsonb NOT NULL DEFAULT '[]'::jsonb,
        created_at timestamptz NOT NULL
      );

      CREATE TABLE ai.draft_outbox (
        event_id uuid PRIMARY KEY,
        topic text NOT NULL,
        event_key text NOT NULL,
        payload jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        published_at timestamptz
      );
      CREATE INDEX draft_outbox_unpublished_idx
        ON ai.draft_outbox (created_at, event_id)
        WHERE published_at IS NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE ai.draft_outbox;
      DROP TABLE ai.drafts;
      DROP INDEX ai.draft_jobs_expired_lease_idx;
      DROP INDEX ai.draft_jobs_claim_idx;
      ALTER TABLE ai.draft_jobs
        DROP COLUMN result,
        DROP COLUMN failure_code,
        DROP COLUMN lease_expires_at,
        DROP COLUMN lease_token,
        DROP COLUMN available_at,
        DROP COLUMN attempts;
    `);
  }
}
