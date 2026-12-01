import { DatabaseSync, SQLInputValue } from 'node:sqlite';

import { DbAdapter, RunResult, SqlBindValue } from '@/core/storage/dbDriver';
import { runMigrations } from '@/core/storage/migrations';

/**
 * Real SQLite adapter powered by Node's built-in `node:sqlite` for deterministic
 * integration tests of migrations, transactions, constraints, and backup/restore.
 */
export async function createTestSqliteDb(): Promise<{
  db: DbAdapter;
  close: () => void;
}> {
  const nativeDb = new DatabaseSync(':memory:');
  let txDepth = 0;

  const adapter: DbAdapter = {
    async execAsync(sql: string): Promise<void> {
      nativeDb.exec(sql);
    },
    async runAsync(sql: string, params: SqlBindValue[] = []): Promise<RunResult> {
      const stmt = nativeDb.prepare(sql);
      const res = stmt.run(...(params as SQLInputValue[]));
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    async getFirstAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T | null> {
      const stmt = nativeDb.prepare(sql);
      const row = stmt.get(...(params as SQLInputValue[])) as T | undefined;
      return row ?? null;
    },
    async getAllAsync<T>(sql: string, params: SqlBindValue[] = []): Promise<T[]> {
      const stmt = nativeDb.prepare(sql);
      return stmt.all(...(params as SQLInputValue[])) as T[];
    },
    async withTransactionAsync<T>(task: (tx: DbAdapter) => Promise<T>): Promise<T> {
      const isTopLevel = txDepth === 0;
      txDepth++;
      if (isTopLevel) {
        nativeDb.exec('BEGIN IMMEDIATE;');
      }
      try {
        const result = await task(adapter);
        if (isTopLevel) {
          nativeDb.exec('COMMIT;');
        }
        return result;
      } catch (err) {
        if (isTopLevel) {
          try {
            nativeDb.exec('ROLLBACK;');
          } catch {
            // Ignore if already rolled back
          }
        }
        throw err;
      } finally {
        txDepth--;
      }
    },
  };

  await runMigrations(adapter);
  return {
    db: adapter,
    close: () => nativeDb.close(),
  };
}
