/**
 * SQLite Memory Store
 *
 * Implements the IMemory interface using SQLite with FTS5 full-text search.
 * Provides persistent storage for agent memories with keyword search capabilities.
 *
 * Features:
 * - SQLite with better-sqlite3 for high performance
 * - FTS5 full-text search for keyword queries
 * - BLOB storage for embeddings
 * - JSON storage for metadata
 * - Workspace and user isolation
 *
 * @module memory/stores/sqlite.store
 */

import 'reflect-metadata'
import { singleton, injectable } from 'tsyringe'
import Database, { type Database as DatabaseType, type Statement } from 'better-sqlite3'
import { z } from 'zod'
import type { Logger } from 'pino'
import {
  type IMemory,
  type MemoryEntry,
  type SearchQuery,
  type SearchResult,
  type CompactionResult,
  MemoryType,
  MemoryEntrySchema,
  SearchQuerySchema,
} from '../../core/interfaces/index.js'
import { MemoryError, ErrorCode, ValidationError } from '../../core/errors/index.js'
import { getLoggerFactory } from '../../observability/logger.js'

// =============================================================================
// Types and Schemas
// =============================================================================

/**
 * SQLite store configuration options
 */
export interface SQLiteStoreConfig {
  /** Path to the SQLite database file (use :memory: for in-memory) */
  dbPath: string
  /** Enable WAL mode for better concurrency (default: true) */
  walMode?: boolean
  /** Enable FTS5 synchronization (default: true) */
  ftsSync?: boolean
  /** Busy timeout in milliseconds (default: 5000) */
  busyTimeout?: number
}

const SQLiteStoreConfigSchema = z.object({
  dbPath: z.string().min(1),
  walMode: z.boolean().default(true),
  ftsSync: z.boolean().default(true),
  busyTimeout: z.number().int().positive().default(5000),
})

/**
 * Internal database row representation
 */
interface MemoryRow {
  id: string
  type: string
  content: string
  embedding: Buffer | null
  metadata: string
  workspace_id: string | null
  user_id: string | null
  created_at: string
  updated_at: string
}

/**
 * FTS search result row
 */
interface FTSResultRow extends MemoryRow {
  rank: number
  snippet: string
}

// =============================================================================
// DI Token
// =============================================================================

export const SQLITE_MEMORY_TOKEN = Symbol('SQLiteMemory')

// =============================================================================
// SQLite Memory Store Implementation
// =============================================================================

/**
 * SQLiteMemoryStore - SQLite-backed memory storage with FTS5 search
 *
 * Implements the IMemory interface for persistent storage of agent memories.
 * Uses better-sqlite3 for synchronous, high-performance SQLite operations.
 */
@singleton()
@injectable()
export class SQLiteMemoryStore implements IMemory {
  public readonly name = 'sqlite-memory-store'

  private db: DatabaseType | null = null
  private readonly logger: Logger
  private readonly config: SQLiteStoreConfig
  private initialized = false

  // Prepared statements for performance
  private stmtInsert: Statement | null = null
  private stmtSelect: Statement | null = null
  private stmtDelete: Statement | null = null
  private stmtUpdate: Statement | null = null

  constructor(config?: Partial<SQLiteStoreConfig>) {
    const factory = getLoggerFactory()
    this.logger = factory.createChild({ component: 'sqlite-memory-store' })

    // Validate and set configuration
    const validatedConfig = SQLiteStoreConfigSchema.parse({
      dbPath: config?.dbPath ?? ':memory:',
      walMode: config?.walMode ?? true,
      ftsSync: config?.ftsSync ?? true,
      busyTimeout: config?.busyTimeout ?? 5000,
    })

    this.config = validatedConfig
    this.logger.info({ config: this.config }, 'SQLiteMemoryStore constructed')
  }

  // ===========================================================================
  // Lifecycle Methods
  // ===========================================================================

  /**
   * Initialize the database and create tables
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('SQLiteMemoryStore already initialized')
      return
    }

    this.logger.info({ dbPath: this.config.dbPath }, 'Initializing SQLite memory store')

    try {
      // Create database connection
      this.db = new Database(this.config.dbPath)

      // Configure database
      this.db.pragma(`busy_timeout = ${this.config.busyTimeout}`)

      if (this.config.walMode && this.config.dbPath !== ':memory:') {
        this.db.pragma('journal_mode = WAL')
        this.db.pragma('synchronous = NORMAL')
      }

      // Enable foreign keys
      this.db.pragma('foreign_keys = ON')

      // Create tables
      this.createTables()

      // Prepare statements
      this.prepareStatements()

      this.initialized = true
      this.logger.info('SQLite memory store initialized successfully')
    } catch (error) {
      this.logger.error({ error }, 'Failed to initialize SQLite memory store')
      throw new MemoryError('Failed to initialize SQLite memory store', {
        code: ErrorCode.MEMORY_ERROR,
        cause: error instanceof Error ? error : undefined,
        store: this.name,
      })
    }
  }

  /**
   * Shutdown the database connection
   */
  async shutdown(): Promise<void> {
    this.logger.info('Shutting down SQLite memory store')

    try {
      if (this.db) {
        // Finalize prepared statements
        this.stmtInsert = null
        this.stmtSelect = null
        this.stmtDelete = null
        this.stmtUpdate = null

        // Close database
        this.db.close()
        this.db = null
      }

      this.initialized = false
      this.logger.info('SQLite memory store shutdown complete')
    } catch (error) {
      this.logger.error({ error }, 'Error during SQLite memory store shutdown')
      throw error
    }
  }

  /**
   * Check if the store is initialized
   */
  isInitialized(): boolean {
    return this.initialized
  }

  // ===========================================================================
  // Database Setup
  // ===========================================================================

  /**
   * Create required database tables
   */
  private createTables(): void {
    if (!this.db) {
      throw new MemoryError('Database not initialized', {
        code: ErrorCode.MEMORY_ERROR,
        store: this.name,
      })
    }

    // Main memories table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN ('episodic', 'semantic', 'procedural', 'working')),
        content TEXT NOT NULL,
        embedding BLOB,
        metadata TEXT NOT NULL DEFAULT '{}',
        workspace_id TEXT,
        user_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `)

    // Create indexes for common queries
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_memories_type ON memories(type);
      CREATE INDEX IF NOT EXISTS idx_memories_workspace ON memories(workspace_id);
      CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id);
      CREATE INDEX IF NOT EXISTS idx_memories_created ON memories(created_at);
    `)

    // FTS5 virtual table for full-text search
    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
        id,
        content,
        metadata,
        content='memories',
        content_rowid='rowid'
      )
    `)

    // Triggers to keep FTS5 in sync with the main table
    if (this.config.ftsSync) {
      this.db.exec(`
        CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
          INSERT INTO memories_fts(rowid, id, content, metadata)
          VALUES (NEW.rowid, NEW.id, NEW.content, NEW.metadata);
        END;

        CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
          INSERT INTO memories_fts(memories_fts, rowid, id, content, metadata)
          VALUES ('delete', OLD.rowid, OLD.id, OLD.content, OLD.metadata);
        END;

        CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
          INSERT INTO memories_fts(memories_fts, rowid, id, content, metadata)
          VALUES ('delete', OLD.rowid, OLD.id, OLD.content, OLD.metadata);
          INSERT INTO memories_fts(rowid, id, content, metadata)
          VALUES (NEW.rowid, NEW.id, NEW.content, NEW.metadata);
        END;
      `)
    }

    this.logger.debug('Database tables created successfully')
  }

  /**
   * Prepare frequently used SQL statements
   */
  private prepareStatements(): void {
    if (!this.db) {
      throw new MemoryError('Database not initialized', {
        code: ErrorCode.MEMORY_ERROR,
        store: this.name,
      })
    }

    this.stmtInsert = this.db.prepare(`
      INSERT INTO memories (id, type, content, embedding, metadata, workspace_id, user_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `)

    this.stmtSelect = this.db.prepare(`
      SELECT id, type, content, embedding, metadata, workspace_id, user_id, created_at, updated_at
      FROM memories WHERE id = ?
    `)

    this.stmtDelete = this.db.prepare(`
      DELETE FROM memories WHERE id = ?
    `)

    this.stmtUpdate = this.db.prepare(`
      UPDATE memories
      SET type = COALESCE(?, type),
          content = COALESCE(?, content),
          embedding = COALESCE(?, embedding),
          metadata = COALESCE(?, metadata),
          workspace_id = COALESCE(?, workspace_id),
          user_id = COALESCE(?, user_id),
          updated_at = datetime('now')
      WHERE id = ?
    `)

    this.logger.debug('Prepared statements created')
  }

  // ===========================================================================
  // IMemory Interface Implementation
  // ===========================================================================

  /**
   * Store a memory entry
   */
  async store(entry: Omit<MemoryEntry, 'id'>): Promise<MemoryEntry> {
    this.ensureInitialized()

    const startTime = performance.now()

    try {
      // Generate unique ID
      const id = this.generateId()

      // Validate entry
      const validatedEntry = MemoryEntrySchema.omit({ id: true }).parse(entry)

      // Convert embedding to Buffer if present
      const embeddingBuffer = validatedEntry.embedding
        ? Buffer.from(new Float32Array(validatedEntry.embedding).buffer)
        : null

      // Serialize metadata
      const metadataJson = JSON.stringify(validatedEntry.metadata)

      // Execute insert
      this.stmtInsert!.run(
        id,
        validatedEntry.type,
        validatedEntry.content,
        embeddingBuffer,
        metadataJson,
        validatedEntry.workspaceId ?? null,
        validatedEntry.userId ?? null
      )

      const storedEntry: MemoryEntry = {
        id,
        type: validatedEntry.type,
        content: validatedEntry.content,
        embedding: validatedEntry.embedding,
        metadata: validatedEntry.metadata,
        workspaceId: validatedEntry.workspaceId,
        userId: validatedEntry.userId,
      }

      const durationMs = performance.now() - startTime
      this.logger.debug({ id, type: storedEntry.type, durationMs }, 'Memory entry stored')

      return storedEntry
    } catch (error) {
      if (error instanceof z.ZodError) {
        throw new ValidationError('Invalid memory entry', {
          code: ErrorCode.VALIDATION_SCHEMA_FAILED,
          issues: error.issues.map((issue: z.ZodIssue) => ({
            field: issue.path.join('.'),
            message: issue.message,
            code: issue.code,
          })),
        })
      }

      this.logger.error({ error }, 'Failed to store memory entry')
      throw MemoryError.storeFailed(this.name, 'entry', error instanceof Error ? error : undefined)
    }
  }

  /**
   * Search memories using keyword search (FTS5)
   */
  async search(query: SearchQuery): Promise<SearchResult> {
    this.ensureInitialized()

    const startTime = performance.now()

    try {
      // Validate query
      const validatedQuery = SearchQuerySchema.parse(query)

      // Build FTS5 query
      const ftsQuery = this.buildFTSQuery(validatedQuery.query)

      // Build SQL with filters
      const { sql, params } = this.buildSearchSQL(validatedQuery, ftsQuery)

      // Execute search
      const rows = this.db!.prepare(sql).all(...params) as FTSResultRow[]

      // Convert rows to SearchResult
      const entries = rows.map((row) => ({
        entry: this.rowToMemoryEntry(row),
        score: this.normalizeScore(row.rank),
        highlights: row.snippet ? [row.snippet] : undefined,
      }))

      const queryTimeMs = performance.now() - startTime

      const result: SearchResult = {
        entries,
        totalCount: entries.length,
        queryTimeMs,
      }

      this.logger.debug(
        { query: validatedQuery.query, resultCount: entries.length, queryTimeMs },
        'Memory search completed'
      )

      return result
    } catch (error) {
      this.logger.error({ error, query: query.query }, 'Memory search failed')
      throw new MemoryError('Memory search failed', {
        code: ErrorCode.MEMORY_RETRIEVE_FAILED,
        cause: error instanceof Error ? error : undefined,
        store: this.name,
      })
    }
  }

  /**
   * Search using hybrid approach (semantic + keyword)
   * Note: Full hybrid search requires vector similarity - this is a basic implementation
   * that will be enhanced by another agent
   */
  async searchHybrid(query: SearchQuery): Promise<SearchResult> {
    // Basic implementation - falls back to keyword search
    // TODO: Implement vector similarity search for hybrid results
    this.logger.debug({ query: query.query }, 'Hybrid search (fallback to keyword)')
    return this.search(query)
  }

  /**
   * Delete a memory entry
   */
  async delete(id: string): Promise<boolean> {
    this.ensureInitialized()

    try {
      const result = this.stmtDelete!.run(id)
      const deleted = result.changes > 0

      if (deleted) {
        this.logger.debug({ id }, 'Memory entry deleted')
      } else {
        this.logger.debug({ id }, 'Memory entry not found for deletion')
      }

      return deleted
    } catch (error) {
      this.logger.error({ error, id }, 'Failed to delete memory entry')
      throw new MemoryError(`Failed to delete memory entry: ${id}`, {
        code: ErrorCode.MEMORY_ERROR,
        cause: error instanceof Error ? error : undefined,
        store: this.name,
        key: id,
      })
    }
  }

  /**
   * Delete multiple entries
   */
  async deleteMany(ids: string[]): Promise<number> {
    this.ensureInitialized()

    if (ids.length === 0) {
      return 0
    }

    try {
      const placeholders = ids.map(() => '?').join(',')
      const stmt = this.db!.prepare(`DELETE FROM memories WHERE id IN (${placeholders})`)
      const result = stmt.run(...ids)

      this.logger.debug({ count: result.changes }, 'Memory entries deleted')
      return result.changes
    } catch (error) {
      this.logger.error({ error, idCount: ids.length }, 'Failed to delete multiple memory entries')
      throw new MemoryError('Failed to delete multiple memory entries', {
        code: ErrorCode.MEMORY_ERROR,
        cause: error instanceof Error ? error : undefined,
        store: this.name,
      })
    }
  }

  /**
   * Compact and optimize memory storage
   */
  async compact(options?: { olderThan?: Date; types?: MemoryType[] }): Promise<CompactionResult> {
    this.ensureInitialized()

    const startTime = performance.now()
    let entriesProcessed = 0
    let entriesRemoved = 0

    try {
      // Build delete query for expired entries
      const conditions: string[] = []
      const params: (string | number)[] = []

      if (options?.olderThan) {
        conditions.push('created_at < ?')
        params.push(options.olderThan.toISOString())
      }

      if (options?.types && options.types.length > 0) {
        const typePlaceholders = options.types.map(() => '?').join(',')
        conditions.push(`type IN (${typePlaceholders})`)
        params.push(...options.types)
      }

      // Also remove expired entries based on metadata.expiresAt
      conditions.push(`
        (json_extract(metadata, '$.expiresAt') IS NOT NULL
         AND json_extract(metadata, '$.expiresAt') < datetime('now'))
      `)

      if (conditions.length > 0) {
        const countStmt = this.db!.prepare(
          `SELECT COUNT(*) as count FROM memories WHERE ${conditions.join(' OR ')}`
        )
        const countResult = countStmt.get(...params) as { count: number }
        entriesProcessed = countResult.count

        const deleteStmt = this.db!.prepare(
          `DELETE FROM memories WHERE ${conditions.join(' OR ')}`
        )
        const deleteResult = deleteStmt.run(...params)
        entriesRemoved = deleteResult.changes
      }

      // Run VACUUM to reclaim space (only for file-based databases)
      let spaceReclaimed = 0
      if (this.config.dbPath !== ':memory:') {
        const beforeSize = this.getDatabaseSize()
        this.db!.exec('VACUUM')
        const afterSize = this.getDatabaseSize()
        spaceReclaimed = Math.max(0, beforeSize - afterSize)
      }

      // Optimize FTS5 index
      this.db!.exec("INSERT INTO memories_fts(memories_fts) VALUES('optimize')")

      const durationMs = performance.now() - startTime

      const result: CompactionResult = {
        entriesProcessed,
        entriesRemoved,
        entriesMerged: 0, // Not implemented in this version
        spaceReclaimed,
        durationMs,
      }

      this.logger.info(
        { entriesProcessed, entriesRemoved, spaceReclaimed, durationMs },
        'Memory compaction completed'
      )

      return result
    } catch (error) {
      this.logger.error({ error }, 'Memory compaction failed')
      throw new MemoryError('Memory compaction failed', {
        code: ErrorCode.MEMORY_ERROR,
        cause: error instanceof Error ? error : undefined,
        store: this.name,
      })
    }
  }

  /**
   * Get a specific entry by ID
   */
  async get(id: string): Promise<MemoryEntry | null> {
    this.ensureInitialized()

    try {
      const row = this.stmtSelect!.get(id) as MemoryRow | undefined

      if (!row) {
        this.logger.debug({ id }, 'Memory entry not found')
        return null
      }

      return this.rowToMemoryEntry(row)
    } catch (error) {
      this.logger.error({ error, id }, 'Failed to get memory entry')
      throw new MemoryError(`Failed to get memory entry: ${id}`, {
        code: ErrorCode.MEMORY_RETRIEVE_FAILED,
        cause: error instanceof Error ? error : undefined,
        store: this.name,
        key: id,
      })
    }
  }

  /**
   * Update an existing entry
   */
  async update(id: string, entry: Partial<MemoryEntry>): Promise<MemoryEntry> {
    this.ensureInitialized()

    try {
      // Check if entry exists
      const existing = await this.get(id)
      if (!existing) {
        throw MemoryError.notFound(this.name, id)
      }

      // Prepare update values
      const embeddingBuffer = entry.embedding
        ? Buffer.from(new Float32Array(entry.embedding).buffer)
        : null

      const metadataJson = entry.metadata ? JSON.stringify(entry.metadata) : null

      // Execute update
      this.stmtUpdate!.run(
        entry.type ?? null,
        entry.content ?? null,
        embeddingBuffer,
        metadataJson,
        entry.workspaceId ?? null,
        entry.userId ?? null,
        id
      )

      // Fetch and return updated entry
      const updated = await this.get(id)
      if (!updated) {
        throw new MemoryError('Failed to retrieve updated entry', {
          code: ErrorCode.MEMORY_ERROR,
          store: this.name,
          key: id,
        })
      }

      this.logger.debug({ id }, 'Memory entry updated')
      return updated
    } catch (error) {
      if (error instanceof MemoryError) {
        throw error
      }

      this.logger.error({ error, id }, 'Failed to update memory entry')
      throw new MemoryError(`Failed to update memory entry: ${id}`, {
        code: ErrorCode.MEMORY_ERROR,
        cause: error instanceof Error ? error : undefined,
        store: this.name,
        key: id,
      })
    }
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  /**
   * Ensure the store is initialized before operations
   */
  private ensureInitialized(): void {
    if (!this.initialized || !this.db) {
      throw new MemoryError('SQLite memory store not initialized', {
        code: ErrorCode.MEMORY_ERROR,
        store: this.name,
      })
    }
  }

  /**
   * Generate a unique ID for a memory entry
   */
  private generateId(): string {
    // Use crypto.randomUUID if available, otherwise fallback
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID()
    }

    // Fallback: timestamp + random hex
    const timestamp = Date.now().toString(36)
    const random = Math.random().toString(36).substring(2, 15)
    return `${timestamp}-${random}`
  }

  /**
   * Convert a database row to a MemoryEntry
   */
  private rowToMemoryEntry(row: MemoryRow): MemoryEntry {
    // Parse metadata
    let metadata: MemoryEntry['metadata']
    try {
      const parsed = JSON.parse(row.metadata)
      metadata = {
        source: parsed.source,
        timestamp: parsed.timestamp ? new Date(parsed.timestamp) : new Date(row.created_at),
        importance: parsed.importance,
        tags: parsed.tags,
        associations: parsed.associations,
        expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : undefined,
      }
    } catch {
      metadata = {
        timestamp: new Date(row.created_at),
      }
    }

    // Parse embedding from Buffer
    let embedding: number[] | undefined
    if (row.embedding) {
      const float32Array = new Float32Array(row.embedding.buffer, row.embedding.byteOffset, row.embedding.length / 4)
      embedding = Array.from(float32Array)
    }

    return {
      id: row.id,
      type: row.type as MemoryType,
      content: row.content,
      embedding,
      metadata,
      workspaceId: row.workspace_id ?? undefined,
      userId: row.user_id ?? undefined,
    }
  }

  /**
   * Build FTS5 query string from user query
   */
  private buildFTSQuery(query: string): string {
    // Escape special FTS5 characters and prepare for search
    const escaped = query
      .replace(/"/g, '""')
      .replace(/\*/g, '')
      .replace(/\+/g, '')
      .replace(/-/g, ' ')
      .trim()

    // Use phrase matching with prefix for partial matches
    if (escaped.includes(' ')) {
      // Multi-word: use phrase search
      return `"${escaped}"*`
    }

    // Single word: use prefix search
    return `${escaped}*`
  }

  /**
   * Build SQL for search with filters
   */
  private buildSearchSQL(
    query: SearchQuery,
    ftsQuery: string
  ): { sql: string; params: (string | number)[] } {
    const params: (string | number)[] = [ftsQuery]
    const conditions: string[] = []

    // Type filter
    if (query.types && query.types.length > 0) {
      const typePlaceholders = query.types.map(() => '?').join(',')
      conditions.push(`m.type IN (${typePlaceholders})`)
      params.push(...query.types)
    }

    // Workspace filter
    if (query.filters?.workspaceId) {
      conditions.push('m.workspace_id = ?')
      params.push(query.filters.workspaceId)
    }

    // User filter
    if (query.filters?.userId) {
      conditions.push('m.user_id = ?')
      params.push(query.filters.userId)
    }

    // Tags filter (check if any tag matches in metadata)
    if (query.filters?.tags && query.filters.tags.length > 0) {
      const tagConditions = query.filters.tags.map(() => "json_extract(m.metadata, '$.tags') LIKE ?").join(' OR ')
      conditions.push(`(${tagConditions})`)
      params.push(...query.filters.tags.map((tag) => `%"${tag}"%`))
    }

    // Date range filter
    if (query.filters?.dateRange?.start) {
      conditions.push('m.created_at >= ?')
      params.push(query.filters.dateRange.start.toISOString())
    }
    if (query.filters?.dateRange?.end) {
      conditions.push('m.created_at <= ?')
      params.push(query.filters.dateRange.end.toISOString())
    }

    // Build final SQL
    const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : ''

    const sql = `
      SELECT
        m.id,
        m.type,
        m.content,
        m.embedding,
        m.metadata,
        m.workspace_id,
        m.user_id,
        m.created_at,
        m.updated_at,
        fts.rank,
        snippet(memories_fts, 1, '<mark>', '</mark>', '...', 32) as snippet
      FROM memories_fts fts
      INNER JOIN memories m ON fts.id = m.id
      WHERE memories_fts MATCH ?
      ${whereClause}
      ORDER BY fts.rank
      LIMIT ?
    `

    params.push(query.limit ?? 10)

    return { sql, params }
  }

  /**
   * Normalize FTS5 rank score to 0-1 range
   */
  private normalizeScore(rank: number): number {
    // FTS5 rank is negative (lower = better match)
    // Convert to 0-1 range where higher = better
    const normalizedRank = Math.abs(rank)
    return Math.max(0, Math.min(1, 1 / (1 + normalizedRank)))
  }

  /**
   * Get database file size in bytes
   */
  private getDatabaseSize(): number {
    if (this.config.dbPath === ':memory:') {
      return 0
    }

    try {
      const fs = require('fs')
      const stats = fs.statSync(this.config.dbPath)
      return stats.size
    } catch {
      return 0
    }
  }

  // ===========================================================================
  // Statistics and Diagnostics
  // ===========================================================================

  /**
   * Get store statistics
   */
  getStats(): {
    initialized: boolean
    totalEntries: number
    entriesByType: Record<string, number>
    databaseSizeBytes: number
  } {
    if (!this.initialized || !this.db) {
      return {
        initialized: false,
        totalEntries: 0,
        entriesByType: {},
        databaseSizeBytes: 0,
      }
    }

    try {
      const totalResult = this.db.prepare('SELECT COUNT(*) as count FROM memories').get() as { count: number }

      const typeResults = this.db
        .prepare('SELECT type, COUNT(*) as count FROM memories GROUP BY type')
        .all() as { type: string; count: number }[]

      const entriesByType: Record<string, number> = {}
      for (const row of typeResults) {
        entriesByType[row.type] = row.count
      }

      return {
        initialized: true,
        totalEntries: totalResult.count,
        entriesByType,
        databaseSizeBytes: this.getDatabaseSize(),
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to get store stats')
      return {
        initialized: true,
        totalEntries: 0,
        entriesByType: {},
        databaseSizeBytes: 0,
      }
    }
  }
}

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Create a SQLiteMemoryStore instance with the given configuration
 */
export function createSQLiteMemoryStore(config?: Partial<SQLiteStoreConfig>): SQLiteMemoryStore {
  return new SQLiteMemoryStore(config)
}
