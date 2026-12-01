import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

import { DbAdapter, RunResult, SqlBindValue } from './dbDriver';
import { runMigrations } from './migrations';

type SqliteExecutor = Pick<
  SQLite.SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync'
>;

function wrapExecutor(exec: SqliteExecutor, rootDb: SQLite.SQLiteDatabase): DbAdapter {
  const adapter: DbAdapter = {
    execAsync(sql: string) {
      return exec.execAsync(sql);
    },
    async runAsync(sql: string, params: SqlBindValue[] = []): Promise<RunResult> {
      const res = await exec.runAsync(sql, params);
      return {
        changes: res.changes,
        lastInsertRowId: res.lastInsertRowId,
      };
    },
    getFirstAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T | null> {
      return exec.getFirstAsync<T>(sql, params);
    },
    getAllAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T[]> {
      return exec.getAllAsync<T>(sql, params);
    },
    async withTransactionAsync<T>(task: (tx: DbAdapter) => Promise<T>): Promise<T> {
      let result!: T;
      if (Platform.OS === 'web') {
        await rootDb.withTransactionAsync(async () => {
          result = await task(adapter);
        });
      } else {
        await rootDb.withExclusiveTransactionAsync(async (txn) => {
          const txAdapter = wrapExecutor(txn, rootDb);
          result = await task(txAdapter);
        });
      }
      return result;
    },
  };
  return adapter;
}

let cachedDbPromise: Promise<DbAdapter> | null = null;

export async function getDatabase(): Promise<DbAdapter> {
  if (!cachedDbPromise) {
    cachedDbPromise = (async () => {
      const sqliteDb = await SQLite.openDatabaseAsync('ramo_invoices.db');
      const adapter = wrapExecutor(sqliteDb, sqliteDb);
      await runMigrations(adapter);
      return adapter;
    })();
  }
  return cachedDbPromise;
}

export function resetCachedDatabaseHandle(): void {
  cachedDbPromise = null;
}
