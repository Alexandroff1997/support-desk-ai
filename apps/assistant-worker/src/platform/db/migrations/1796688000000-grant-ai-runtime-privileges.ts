import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantAiRuntimePrivileges1796688000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA ai
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ai_runtime;
      ALTER DEFAULT PRIVILEGES IN SCHEMA ai
        GRANT USAGE ON SEQUENCES TO ai_runtime;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA ai
        REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM ai_runtime;
      ALTER DEFAULT PRIVILEGES IN SCHEMA ai
        REVOKE USAGE ON SEQUENCES FROM ai_runtime;
    `);
  }
}
