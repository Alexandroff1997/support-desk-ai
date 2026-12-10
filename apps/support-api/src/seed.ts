import { DataSource } from 'typeorm';
import { validateEnv } from './config/env.schema';
import { hashPassword } from './modules/auth/password';
import { createDataSourceOptions } from './platform/db/data-source.options';

const demoAccounts = [
  {
    email: 'customer1@example.test',
    role: 'customer',
    name: 'Demo Customer 1',
  },
  {
    email: 'customer2@example.test',
    role: 'customer',
    name: 'Demo Customer 2',
  },
  { email: 'agent1@example.test', role: 'agent', name: 'Demo Agent 1' },
  { email: 'agent2@example.test', role: 'agent', name: 'Demo Agent 2' },
] as const;

const demoOrders = [
  { number: 1042, email: 'customer1@example.test', status: 'shipped' },
  { number: 1048, email: 'customer1@example.test', status: 'processing' },
  { number: 1051, email: 'customer2@example.test', status: 'delivered' },
] as const;

export async function seedDemo(): Promise<void> {
  if (process.env.NODE_ENV === 'production' || process.env.DEMO_SEED !== '1') {
    throw new Error('Set DEMO_SEED=1 to enable demo data outside production');
  }
  const password = process.env.DEMO_PASSWORD ?? 'SupportDeskDemo123!';
  if (password.length < 1 || password.length > 128) {
    throw new Error('DEMO_PASSWORD must contain 1 to 128 characters');
  }
  const url = validateEnv(process.env).DATABASE_URL;
  if (!url) throw new Error('API_DATABASE_URL is required to seed demo data');

  const db = new DataSource(createDataSourceOptions(url));
  await db.initialize();
  try {
    await db.transaction(async (manager) => {
      for (const { email, role, name } of demoAccounts) {
        const [existing] = await manager.query<{ role: string }[]>(
          'SELECT role FROM support.users WHERE email = $1',
          [email],
        );
        if (existing) {
          if (existing.role !== role)
            throw new Error('Demo account exists with an unexpected role');
          continue;
        }
        const hash = await hashPassword(password);
        await manager.query(
          `INSERT INTO support.users (email, password_hash, role, display_name)
           VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING`,
          [email, hash, role, name],
        );
      }

      await manager.query(
        `INSERT INTO support.categories (id, name) VALUES
           ('a1000000-0000-4000-8000-000000000001', 'Orders'),
           ('a1000000-0000-4000-8000-000000000002', 'Account'),
           ('a1000000-0000-4000-8000-000000000003', 'Other')
         ON CONFLICT (id) DO NOTHING`,
      );

      for (const { number, email, status } of demoOrders) {
        const [inserted] = await manager.query<{ number: number }[]>(
          `INSERT INTO support.orders (number, customer_id, status)
           SELECT $1, id, $3 FROM support.users WHERE email = $2 AND role = 'customer'
           ON CONFLICT (number) DO NOTHING
           RETURNING number`,
          [number, email, status],
        );
        if (inserted) continue;

        const [owned] = await manager.query<unknown[]>(
          `SELECT 1 FROM support.orders o JOIN support.users u ON u.id = o.customer_id
           WHERE o.number = $1 AND u.email = $2 AND u.role = 'customer'
           FOR SHARE OF o, u`,
          [number, email],
        );
        if (!owned)
          throw new Error(
            `Demo order ${number} is not owned by the demo customer`,
          );
      }
    });
  } finally {
    await db.destroy();
  }
}

if (require.main === module) {
  void seedDemo().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
