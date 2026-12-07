import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantSupportRuntimePrivileges1796688000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA support
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO support_runtime;
      ALTER DEFAULT PRIVILEGES IN SCHEMA support
        GRANT USAGE ON SEQUENCES TO support_runtime;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA support
        REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM support_runtime;
      ALTER DEFAULT PRIVILEGES IN SCHEMA support
        REVOKE USAGE ON SEQUENCES FROM support_runtime;
    `);
  }
}
