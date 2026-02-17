/**
 * Memory Stores
 *
 * Re-exports all memory store implementations.
 *
 * @module memory/stores
 */

// SQLite memory store with FTS5 full-text search (implements core/interfaces IMemory)
export {
  SQLiteMemoryStore,
  SQLITE_MEMORY_TOKEN,
  createSQLiteMemoryStore,
  type SQLiteStoreConfig,
} from './sqlite.store.js'

// In-memory key-value store (implements core/container IMemory)
export {
  InMemoryKVStore,
  IN_MEMORY_STORE_TOKEN,
  createInMemoryKVStore,
  InMemoryStoreConfigSchema,
  type InMemoryStoreConfig,
} from './in-memory.store.js'
