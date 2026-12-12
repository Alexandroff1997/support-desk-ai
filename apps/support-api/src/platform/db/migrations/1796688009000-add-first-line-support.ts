import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFirstLineSupport1796688009000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE support.messages
        DROP CONSTRAINT messages_author_role_check,
        ALTER COLUMN author_id DROP NOT NULL,
        ADD COLUMN bot_solution boolean NOT NULL DEFAULT false,
        ADD COLUMN bot_action text CHECK (bot_solution AND bot_action IN ('confirm', 'continue') OR bot_action IS NULL),
        ADD CONSTRAINT messages_author_role_check CHECK (
          (author_role IN ('customer', 'agent') AND author_id IS NOT NULL AND NOT bot_solution)
          OR (author_role = 'bot' AND author_id IS NULL)
          OR (author_role = 'system' AND author_id IS NULL AND NOT bot_solution)
        );

      ALTER TABLE support.tickets
        ADD COLUMN bot_state text CHECK (
          bot_state IN ('answering', 'waiting_customer', 'awaiting_confirmation', 'waiting_agent', 'closed')
        ),
        ADD COLUMN bot_due_at timestamptz,
        ADD COLUMN bot_lease_id uuid,
        ADD COLUMN bot_lease_until timestamptz,
        ADD COLUMN bot_confirmation_message_id uuid REFERENCES support.messages(id),
        ADD COLUMN bot_clarifications integer NOT NULL DEFAULT 0 CHECK (bot_clarifications >= 0),
        ADD COLUMN bot_failed_solutions integer NOT NULL DEFAULT 0 CHECK (bot_failed_solutions >= 0),
        ADD COLUMN bot_replies integer NOT NULL DEFAULT 0 CHECK (bot_replies >= 0),
        ADD COLUMN bot_model_summary text,
        ADD COLUMN bot_handoff_reason text,
        ADD COLUMN bot_handoff_summary text,
        ADD CONSTRAINT tickets_bot_lifecycle_check CHECK (CASE
          WHEN bot_state IS NULL THEN bot_due_at IS NULL AND bot_confirmation_message_id IS NULL
          WHEN bot_state = 'closed' THEN assignee_id IS NULL AND status = 'closed'
              AND bot_due_at IS NULL AND bot_confirmation_message_id IS NULL
          ELSE assignee_id IS NULL AND status = 'open'
              AND (bot_due_at IS NOT NULL) = (bot_state = 'answering')
              AND (bot_confirmation_message_id IS NOT NULL) = (bot_state = 'awaiting_confirmation')
        END),
        ADD CONSTRAINT tickets_bot_lease_check CHECK (
          (bot_lease_id IS NULL AND bot_lease_until IS NULL)
          OR (bot_state IS NOT DISTINCT FROM 'answering' AND bot_lease_id IS NOT NULL AND bot_lease_until IS NOT NULL)
        );
      CREATE INDEX tickets_bot_due_idx ON support.tickets (bot_due_at, id) WHERE bot_state = 'answering';
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM support.tickets WHERE bot_state IS NOT NULL OR bot_handoff_reason IS NOT NULL) THEN
          RAISE EXCEPTION 'Cannot revert first-line support after bot conversations have been recorded';
        END IF;
      END $$;
      DROP INDEX support.tickets_bot_due_idx;
      ALTER TABLE support.tickets
        DROP CONSTRAINT tickets_bot_lifecycle_check,
        DROP CONSTRAINT tickets_bot_lease_check,
        DROP COLUMN bot_state,
        DROP COLUMN bot_due_at,
        DROP COLUMN bot_lease_id,
        DROP COLUMN bot_lease_until,
        DROP COLUMN bot_confirmation_message_id,
        DROP COLUMN bot_clarifications,
        DROP COLUMN bot_failed_solutions,
        DROP COLUMN bot_replies,
        DROP COLUMN bot_model_summary,
        DROP COLUMN bot_handoff_reason,
        DROP COLUMN bot_handoff_summary;
      ALTER TABLE support.messages
        DROP CONSTRAINT messages_author_role_check,
        DROP COLUMN bot_action,
        DROP COLUMN bot_solution,
        ALTER COLUMN author_id SET NOT NULL,
        ADD CONSTRAINT messages_author_role_check CHECK (author_role IN ('customer', 'agent'));
    `);
  }
}
