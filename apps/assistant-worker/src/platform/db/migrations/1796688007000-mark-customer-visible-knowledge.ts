import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MarkCustomerVisibleKnowledge1796688007000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE ai.chunks ADD COLUMN customer_visible boolean NOT NULL DEFAULT false',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE ai.chunks DROP COLUMN customer_visible',
    );
  }
}
