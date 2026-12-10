import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTicketResolutionDeadline1796688008000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE support.tickets ADD COLUMN resolution_due_at timestamptz;

      UPDATE support.tickets
         SET resolution_due_at = statement_timestamp() + interval '2 minutes'
       WHERE status = 'resolved';

      CREATE INDEX tickets_pending_resolution_idx
        ON support.tickets (resolution_due_at)
        WHERE status = 'resolved' AND resolution_due_at IS NOT NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE support.tickets DROP COLUMN resolution_due_at',
    );
  }
}
