import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sql } from 'kysely';
import { db, closeDatabase } from './db/db.js';

for (const migrationFile of ['003_user_cookies.sql', '004_artifact_change_log.sql', '005_user_reputation.sql']) {
  const migration = await readFile(resolve('migrations', migrationFile), 'utf8');
  await sql.raw(migration).execute(db);
}

console.log('Database migrations are ready.');
await closeDatabase();
