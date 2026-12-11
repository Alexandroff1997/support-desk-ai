import { readFileSync } from 'node:fs';
import { loginRequestSchema, userSchema } from '@support-desk/contracts';
import { DataSource } from 'typeorm';
import { validateEnv } from './config/env.schema';
import { hashPassword } from './modules/auth/password';
import { createDataSourceOptions } from './platform/db/data-source.options';

async function main(): Promise<void> {
  const [email, role, displayName = null] = process.argv.slice(2);
  if (process.stdin.isTTY || !email || !role || process.argv.length > 5) {
    throw new Error(
      'Usage: pipe a password to node dist/provision-user.js EMAIL ROLE [DISPLAY_NAME]',
    );
  }

  const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  const credentials = loginRequestSchema.safeParse({
    email: email.toLowerCase(),
    password,
  });
  const profile = userSchema.pick({ role: true, displayName: true }).safeParse({
    role,
    displayName,
  });
  if (!credentials.success || password.length < 12 || !profile.success) {
    throw new Error(
      'Supply a valid email, a password of 12 to 128 characters, and role agent or customer. Display name is optional and limited to 120 characters.',
    );
  }

  const { DATABASE_URL } = validateEnv(process.env);
  if (!DATABASE_URL) throw new Error('API_DATABASE_URL is required');
  const passwordHash = await hashPassword(password);
  const db = await new DataSource(
    createDataSourceOptions(DATABASE_URL),
  ).initialize();
  try {
    const rows = await db.query<{ id: string }[]>(
      `INSERT INTO support.users (email, password_hash, role, display_name)
       VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING id`,
      [
        credentials.data.email,
        passwordHash,
        profile.data.role,
        profile.data.displayName,
      ],
    );
    if (rows.length === 0)
      throw new Error('An account with this email already exists');
    console.log(`Created account ${rows[0].id}`);
  } finally {
    await db.destroy();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Account creation failed',
  );
  process.exitCode = 1;
});
