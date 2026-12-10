import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTicketRequestIdempotency1796688006000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE support.tickets
        ADD COLUMN client_request_id uuid;

      CREATE UNIQUE INDEX tickets_customer_request_id_unique_idx
        ON support.tickets (customer_id, client_request_id)
        WHERE client_request_id IS NOT NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX support.tickets_customer_request_id_unique_idx;
      ALTER TABLE support.tickets DROP COLUMN client_request_id;
    `);
  }
}
