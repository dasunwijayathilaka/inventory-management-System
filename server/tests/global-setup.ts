import { config } from '../config';
import { runMigrations } from '../db/migrate';
import { pool } from '../db/pool';

const EXPECTED_TEST_DATABASE = 'inventory_management_test';

export default async function globalSetup(): Promise<void> {
  if (
    process.env.NODE_ENV !== 'test' ||
    !config.isTest ||
    process.env.ALLOW_TEST_DB_RESET !== 'yes'
  ) {
    throw new Error('Test database reset blocked: test-mode confirmation required.');
  }

  const selectedUrl = new URL(config.databaseUrl);
  const testUrl = new URL(process.env.TEST_DATABASE_URL ?? '');
  const devUrl = new URL(process.env.DATABASE_URL ?? '');

  const databaseName = (url: URL): string =>
    decodeURIComponent(url.pathname.slice(1));

  const databaseIdentity = (url: URL): string =>
    `${url.hostname.toLowerCase()}:${url.port || '5432'}/${databaseName(url)}`;

  const allowedHosts = new Set([
    'localhost',
    '127.0.0.1',
    '[::1]'
  ]);

  if (
    config.databaseUrl !== process.env.TEST_DATABASE_URL ||
    databaseIdentity(selectedUrl) !== databaseIdentity(testUrl) ||
    databaseIdentity(testUrl) === databaseIdentity(devUrl) ||
    !allowedHosts.has(testUrl.hostname.toLowerCase()) ||
    databaseName(testUrl) !== EXPECTED_TEST_DATABASE
  ) {
    throw new Error('Test database reset blocked: unsafe database target.');
  }

  try {
    const client = await pool.connect();

    try {
      const result = await client.query<{ name: string }>(
        'SELECT current_database() AS name'
      );

      if (result.rows[0]?.name !== EXPECTED_TEST_DATABASE) {
        throw new Error('Test database reset blocked: database identity mismatch.');
      }

      await client.query('DROP SCHEMA public CASCADE');
      await client.query('CREATE SCHEMA public');
    } finally {
      client.release();
    }

    await runMigrations();
  } finally {
    await pool.end();
  }
}