import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { Prepared, WinsDatabase } from '../../../worker/wins'

/** Execute the production SQL against SQLite, including transactional D1 batches. */
export function sqliteDb() {
  const sqlite = new DatabaseSync(':memory:')
  const statements = new WeakMap<Prepared, { query: string; values: SQLInputValue[] }>()
  function prepare(query: string, values: SQLInputValue[] = []): Prepared {
    const statement: Prepared = {
      bind(...next: unknown[]) { return prepare(query, next as SQLInputValue[]) },
      async all<T>() { return { results: sqlite.prepare(query).all(...values) as T[] } },
      async run() { return sqlite.prepare(query).run(...values) },
    }
    statements.set(statement, { query, values })
    return statement
  }
  const db: WinsDatabase = {
    prepare,
    async batch(batch) {
      sqlite.exec('BEGIN')
      try {
        for (const statement of batch) {
          const { query, values } = statements.get(statement)!
          sqlite.prepare(query).run(...values)
        }
        sqlite.exec('COMMIT')
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
  return { db, sqlite }
}
