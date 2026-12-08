import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssistantProjections1796688005000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE support.orders
        ADD COLUMN status text NOT NULL DEFAULT 'processing'
          CHECK (status IN ('processing', 'shipped', 'delivered', 'cancelled'));

      ALTER TABLE support.ticket_drafts
        ADD COLUMN citations jsonb NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE support.ticket_drafts DROP COLUMN citations;
      ALTER TABLE support.orders DROP COLUMN status;
    `);
  }
}
