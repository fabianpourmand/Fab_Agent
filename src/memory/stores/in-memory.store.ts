/**
 * In-Memory Key-Value Store
 *
 * Implements the core/container IMemory interface with a simple in-memory
 * Map. Supports TTL, namespacing, tags, and basic text search.
 *
 * Suitable for development, testing, and short-lived session data.
 *
 * @module memory/stores/in-memory.store
 */

import 'reflect-metadata'
import { singleton, injectable } from 'tsyringe'
import { z } from 'zod'
import type { Logger } from 'pino'
import {
  type IMemory,
  type MemoryOptions,
  type MemoryQuery,
  type MemorySearchResult,
} from '../../core/container.js'
import { getLoggerFactory } from '../../observability/logger.js'

// =============================================================================
// Types
// =============================================================================

interface StoredEntry {
  value: unknown
  namespace?: string
  tags?: string[]
  expiresAt?: number
}

// =============================================================================
// Config Schema
// =============================================================================

export const InMemoryStoreConfigSchema = z.object({
  /** Enable automatic TTL expiration checks (default: true) */
  enableTTL: z.boolean().default(true),
  /** Interval in ms to sweep expired entries (default: 60000) */
  sweepInterval: z.number().int().positive().default(60_000),
})

export type InMemoryStoreConfig = z.infer<typeof InMemoryStoreConfigSchema>

// =============================================================================
// DI Token
// =============================================================================

export const IN_MEMORY_STORE_TOKEN = Symbol('InMemoryStore')

// =============================================================================
// InMemoryKVStore
// =============================================================================

/**
 * InMemoryKVStore - in-process key-value store implementing IMemory
 *
 * Used by SolutionMemoryService, CompactionService, and DocumentKnowledgeBase
 * as the injectable memory backend when no external store is configured.
 */
@singleton()
@injectable()
export class InMemoryKVStore implements IMemory {
  public readonly id = 'in-memory-kv-store'
  public readonly name = 'In-Memory KV Store'
  public readonly type = 'memory'

  private readonly store = new Map<string, StoredEntry>()
  private readonly logger: Logger
  private readonly config: InMemoryStoreConfig
  private sweepTimer: ReturnType<typeof setInterval> | null = null
  private initialized = false

  constructor(config?: Partial<InMemoryStoreConfig>) {
    this.logger = getLoggerFactory().createChild({ component: 'in-memory-kv-store' })
    this.config = InMemoryStoreConfigSchema.parse(config ?? {})
  }

  // ===========================================================================
  // ILifecycle
  // ===========================================================================

  async initialize(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('InMemoryKVStore already initialized')
      return
    }

    if (this.config.enableTTL) {
      this.sweepTimer = setInterval(() => this.sweepExpired(), this.config.sweepInterval)
    }

    this.initialized = true
    this.logger.info({ sweepInterval: this.config.sweepInterval }, 'InMemoryKVStore initialized')
  }

  async shutdown(): Promise<void> {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer)
      this.sweepTimer = null
    }

    this.store.clear()
    this.initialized = false
    this.logger.info('InMemoryKVStore shutdown')
  }

  isInitialized(): boolean {
    return this.initialized
  }

  // ===========================================================================
  // IMemory (key-value operations)
  // ===========================================================================

  async set(key: string, value: unknown, options?: MemoryOptions): Promise<void> {
    const expiresAt = options?.ttl ? Date.now() + options.ttl * 1000 : undefined

    this.store.set(key, {
      value,
      namespace: options?.namespace,
      tags: options?.tags,
      expiresAt,
    })

    this.logger.debug({ key, namespace: options?.namespace }, 'KV set')
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    const entry = this.store.get(key)

    if (!entry) {
      return null
    }

    // Check TTL
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return null
    }

    return entry.value as T
  }

  async delete(key: string): Promise<boolean> {
    const deleted = this.store.delete(key)
    this.logger.debug({ key, deleted }, 'KV delete')
    return deleted
  }

  async exists(key: string): Promise<boolean> {
    const entry = this.store.get(key)

    if (!entry) {
      return false
    }

    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return false
    }

    return true
  }

  async search(query: MemoryQuery): Promise<MemorySearchResult[]> {
    const results: MemorySearchResult[] = []
    const now = Date.now()

    for (const [key, entry] of this.store) {
      // Skip expired entries
      if (entry.expiresAt && now > entry.expiresAt) {
        continue
      }

      // Filter by namespace
      if (query.namespace && entry.namespace !== query.namespace) {
        continue
      }

      // Filter by tags (any match)
      if (query.tags && query.tags.length > 0) {
        const entryTags = entry.tags ?? []
        const hasTag = query.tags.some((tag) => entryTags.includes(tag))
        if (!hasTag) {
          continue
        }
      }

      // Text search against serialized value
      let score = 1.0
      if (query.text && query.text.trim().length > 0) {
        const serialized = this.serialize(entry.value)
        const queryLower = query.text.toLowerCase()
        const valueLower = serialized.toLowerCase()

        if (!valueLower.includes(queryLower)) {
          continue
        }

        // Score based on term frequency
        const terms = queryLower.split(/\s+/)
        const matchCount = terms.filter((t) => valueLower.includes(t)).length
        score = matchCount / terms.length
      }

      results.push({ key, value: entry.value, score })
    }

    // Sort by score descending
    results.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))

    // Apply offset and limit
    const offset = query.offset ?? 0
    const limit = query.limit ?? results.length

    return results.slice(offset, offset + limit)
  }

  async clear(): Promise<void> {
    this.store.clear()
    this.logger.info('InMemoryKVStore cleared')
  }

  // ===========================================================================
  // Private Helpers
  // ===========================================================================

  /** Remove all expired entries */
  private sweepExpired(): void {
    const now = Date.now()
    let swept = 0

    for (const [key, entry] of this.store) {
      if (entry.expiresAt && now > entry.expiresAt) {
        this.store.delete(key)
        swept++
      }
    }

    if (swept > 0) {
      this.logger.debug({ swept }, 'Swept expired entries')
    }
  }

  /** Serialize a value for text search */
  private serialize(value: unknown): string {
    if (typeof value === 'string') {
      return value
    }
    try {
      return JSON.stringify(value)
    } catch {
      return String(value)
    }
  }

  // ===========================================================================
  // Diagnostics
  // ===========================================================================

  /** Get number of stored entries (excluding expired) */
  size(): number {
    const now = Date.now()
    let count = 0
    for (const entry of this.store.values()) {
      if (!entry.expiresAt || now <= entry.expiresAt) {
        count++
      }
    }
    return count
  }
}

// =============================================================================
// Factory
// =============================================================================

export function createInMemoryKVStore(config?: Partial<InMemoryStoreConfig>): InMemoryKVStore {
  return new InMemoryKVStore(config)
}
