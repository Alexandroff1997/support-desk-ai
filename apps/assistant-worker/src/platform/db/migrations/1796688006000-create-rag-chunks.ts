import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRagChunks1796688006000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE ai.chunks (
        embedding_model text NOT NULL,
        source_id varchar(80) NOT NULL,
        title varchar(160) NOT NULL,
        content text NOT NULL,
        embedding extensions.vector(256) NOT NULL,
        PRIMARY KEY (embedding_model, source_id)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE ai.chunks');
  }
}
