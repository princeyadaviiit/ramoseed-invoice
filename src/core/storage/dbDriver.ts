export type SqlBindValue = string | number | null;

export interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

/**
 * Minimal async SQLite driver abstraction shared between Expo SQLite (runtime)
 * and Node SQLite (automated integration tests).
 */
export interface DbAdapter {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SqlBindValue[]): Promise<RunResult>;
  getFirstAsync<T>(sql: string, params?: SqlBindValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: SqlBindValue[]): Promise<T[]>;
  withTransactionAsync<T>(task: (tx: DbAdapter) => Promise<T>): Promise<T>;
}
