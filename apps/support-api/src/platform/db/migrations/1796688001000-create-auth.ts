import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuth1796688001000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE support.users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL UNIQUE CHECK (email = lower(email)),
        password_hash text NOT NULL,
        role text NOT NULL CHECK (role IN ('customer', 'agent')),
        display_name text NULL
      );

      CREATE TABLE support.sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES support.users(id) ON DELETE CASCADE,
        token_hash text NOT NULL UNIQUE,
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz NULL
      );
      CREATE INDEX sessions_user_id_idx ON support.sessions(user_id);
      CREATE INDEX sessions_expiry_idx ON support.sessions(expires_at);

      CREATE TABLE support.auth_login_limits (
        scope text NOT NULL CHECK (scope IN ('ip', 'email')),
        key_hash text NOT NULL,
        window_start timestamptz NOT NULL,
        attempts integer NOT NULL CHECK (attempts > 0),
        PRIMARY KEY (scope, key_hash)
      );
      CREATE INDEX auth_login_limits_expiry_idx ON support.auth_login_limits(window_start);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE support.auth_login_limits;
      DROP TABLE support.sessions;
      DROP TABLE support.users;
    `);
  }
}
