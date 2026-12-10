import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDraftReviewFlag1796688007000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE support.ticket_drafts ADD COLUMN needs_human boolean');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE support.ticket_drafts DROP COLUMN needs_human');
  }
}
