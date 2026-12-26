import { config } from '../config.js';
import { PostgresDatabase } from './postgres.js';
import { SqliteDatabase } from './sqlite.js';
import type { Database } from './types.js';

export function createDatabase(databaseUrl = config.databaseUrl, sqlitePath = config.sqlitePath): Database {
  if (databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)) {
    return new PostgresDatabase(databaseUrl);
  }
  return new SqliteDatabase(sqlitePath);
}

export type { Database, MatchRow, PushSubscriptionRow, StoredUser } from './types.js';
