/**
 * Hybrid Search Service
 *
 * Implements hybrid search combining keyword (FTS5) and semantic (vector) search
 * using Reciprocal Rank Fusion (RRF) algorithm to combine results.
 *
 * RRF Formula: score = sum(1 / (k + rank)) where k = 60 (standard)
 *
 * @module memory/search/hybrid.search
 */

import 'reflect-metadata'
import { injectable, singleton, inject } from 'tsyringe'
import { z } from 'zod'
import type { Logger } from 'pino'
import {
  type MemoryEntry,
  type SearchQuery,
  type SearchResult,
  MemoryType,
  SearchQuerySchema,
} from '../../core/interfaces/index.js'
import { MemoryError, ErrorCode, ValidationError } from '../../core/errors/index.js'
import { getLoggerFactory } from '../../observability/logger.js'
import { type IEmbeddingProvider, EMBEDDING_PROVIDER_TOKEN } from './embedding.provider.js'

// Re-export for convenience
export { type IEmbeddingProvider }

/**
 * SQLite store interface for memory operations
 */
export interface ISQLiteStore {
  /**
   * Perform full-text search using FTS5
   */
  searchFTS(query: string, options?: FTSSearchOptions): Promise<FTSSearchResult[]>

  /**
   * Perform vector similarity search
   */
  searchVector(embedding: number[], options?: VectorSearchOptions): Promise<VectorSearchResult[]>

  /**
   * Get a memory entry by ID
   */
  getById(id: string): Promise<MemoryEntry | null>
}

/**
 * FTS search options
 */
export interface FTSSearchOptions {
  limit?: number
  offset?: number
  workspaceId?: string
  userId?: string
  types?: MemoryType[]
  tags?: string[]
  dateRange?: {
    start?: Date
    end?: Date
  }
}

/**
 * FTS search result
 */
export interface FTSSearchResult {
  id: string
  entry: MemoryEntry
  rank: number
  bm25Score: number
  highlights?: string[]
}

/**
 * Vector search options
 */
export interface VectorSearchOptions {
  limit?: number
  offset?: number
  threshold?: number
  workspaceId?: string
  userId?: string
  types?: MemoryType[]
  tags?: string[]
  dateRange?: {
    start?: Date
    end?: Date
  }
}

/**
 * Vector search result
 */
export interface VectorSearchResult {
  id: string
  entry: MemoryEntry
  similarity: number
}

/**
 * Hybrid search options
 */
export interface HybridSearchOptions {
  /** Weight for keyword search results (0-1) */
  keywordWeight?: number
  /** Weight for semantic search results (0-1) */
  semanticWeight?: number
  /** Minimum similarity threshold for semantic search */
  threshold?: number
  /** Filter by workspace */
  workspaceId?: string
  /** Filter by user */
  userId?: string
  /** Filter by memory types */
  types?: MemoryType[]
  /** Filter by tags */
  tags?: string[]
  /** Filter by date range */
  dateRange?: {
    start?: Date
    end?: Date
  }
}

/**
 * Internal search result with RRF score
 */
interface RRFScoredResult {
  id: string
  entry: MemoryEntry
  rrfScore: number
  keywordRank?: number
  semanticRank?: number
  keywordScore?: number
  semanticSimilarity?: number
  highlights?: string[]
}

// =============================================================================
// Zod Schemas
// =============================================================================

/**
 * Schema for validating hybrid search options
 */
export const HybridSearchOptionsSchema = z.object({
  keywordWeight: z.number().min(0).max(1).optional().default(0.5),
  semanticWeight: z.number().min(0).max(1).optional().default(0.5),
  threshold: z.number().min(0).max(1).optional(),
  workspaceId: z.string().optional(),
  userId: z.string().optional(),
  types: z.array(z.nativeEnum(MemoryType)).optional(),
  tags: z.array(z.string()).optional(),
  dateRange: z.object({
    start: z.date().optional(),
    end: z.date().optional(),
  }).optional(),
})

/**
 * Schema for hybrid search query
 */
export const HybridSearchQuerySchema = z.object({
  query: z.string().min(1, 'Query cannot be empty'),
  limit: z.number().int().positive().max(100).optional().default(10),
  options: HybridSearchOptionsSchema.optional(),
})

export type HybridSearchQuery = z.infer<typeof HybridSearchQuerySchema>

// =============================================================================
// Constants
// =============================================================================

/**
 * Standard RRF constant (k parameter)
 * Higher values reduce the impact of ranking position differences
 */
const RRF_K = 60

/**
 * DI Token for HybridSearchService
 */
export const HYBRID_SEARCH_TOKEN = Symbol('HybridSearchService')

/**
 * DI Token for SQLite Store
 */
export const SQLITE_STORE_TOKEN = Symbol('SQLiteStore')

// Re-export EMBEDDING_PROVIDER_TOKEN for compatibility
export { EMBEDDING_PROVIDER_TOKEN }

// =============================================================================
// Cosine Similarity
// =============================================================================

/**
 * Calculate cosine similarity between two vectors
 *
 * @param a First vector
 * @param b Second vector
 * @returns Cosine similarity score between -1 and 1
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new ValidationError('Vector dimensions must match', {
      code: ErrorCode.VALIDATION_INVALID_TYPE,
      details: {
        expectedLength: a.length,
        actualLength: b.length,
      },
    })
  }

  if (a.length === 0) {
    return 0
  }

  let dotProduct = 0
  let normA = 0
  let normB = 0

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }

  const magnitudeA = Math.sqrt(normA)
  const magnitudeB = Math.sqrt(normB)

  if (magnitudeA === 0 || magnitudeB === 0) {
    return 0
  }

  return dotProduct / (magnitudeA * magnitudeB)
}

/**
 * Normalize cosine similarity from [-1, 1] to [0, 1]
 *
 * @param similarity Cosine similarity value
 * @returns Normalized similarity between 0 and 1
 */
export function normalizeCosineSimilarity(similarity: number): number {
  return (similarity + 1) / 2
}

// =============================================================================
// Hybrid Search Service
// =============================================================================

/**
 * HybridSearchService - Combines keyword and semantic search with RRF
 *
 * This service provides hybrid search capabilities by:
 * 1. Executing keyword search using FTS5
 * 2. Executing semantic search using vector similarity
 * 3. Combining results using Reciprocal Rank Fusion (RRF)
 * 4. De-duplicating and sorting by combined score
 */
@singleton()
@injectable()
export class HybridSearchService {
  private readonly logger: Logger
  private initialized = false

  constructor(
    @inject(SQLITE_STORE_TOKEN) private readonly store: ISQLiteStore,
    @inject(EMBEDDING_PROVIDER_TOKEN) private readonly embeddingProvider: IEmbeddingProvider
  ) {
    const factory = getLoggerFactory()
    this.logger = factory.createChild({ component: 'hybrid-search' })
    this.logger.info('HybridSearchService constructed')
  }

  // ===========================================================================
  // Lifecycle Methods
  // ===========================================================================

  /**
   * Initialize the hybrid search service
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('HybridSearchService already initialized')
      return
    }

    this.logger.info('Initializing HybridSearchService...')

    try {
      // Verify embedding provider is ready
      const dimension = this.embeddingProvider.dimensions
      this.logger.debug({ embeddingDimension: dimension }, 'Embedding provider ready')

      this.initialized = true
      this.logger.info('HybridSearchService initialized successfully')
    } catch (error) {
      this.logger.error({ error }, 'Failed to initialize HybridSearchService')
      throw new MemoryError('Failed to initialize hybrid search service', {
        code: ErrorCode.MEMORY_INDEX_FAILED,
        cause: error instanceof Error ? error : new Error(String(error)),
      })
    }
  }

  /**
   * Shutdown the hybrid search service
   */
  async shutdown(): Promise<void> {
    this.logger.info('Shutting down HybridSearchService...')
    this.initialized = false
    this.logger.info('HybridSearchService shutdown complete')
  }

  /**
   * Check if the service is initialized
   */
  isInitialized(): boolean {
    return this.initialized
  }

  // ===========================================================================
  // Main Search Method
  // ===========================================================================

  /**
   * Perform hybrid search combining keyword and semantic search
   *
   * @param query Search query string
   * @param limit Maximum number of results to return
   * @param options Search options including weights and filters
   * @returns Search results with combined RRF scores
   */
  async search(
    query: string,
    limit?: number,
    options?: HybridSearchOptions
  ): Promise<SearchResult> {
    const startTime = performance.now()

    // Validate input
    const validationResult = HybridSearchQuerySchema.safeParse({
      query,
      limit,
      options,
    })

    if (!validationResult.success) {
      throw new ValidationError('Invalid search query', {
        code: ErrorCode.VALIDATION_SCHEMA_FAILED,
        issues: validationResult.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
          code: issue.code,
        })),
      })
    }

    const validatedQuery = validationResult.data
    const effectiveLimit = validatedQuery.limit ?? 10
    const opts: HybridSearchOptions = validatedQuery.options ?? {}
    const keywordWeight = opts.keywordWeight ?? 0.5
    const semanticWeight = opts.semanticWeight ?? 0.5

    this.logger.debug(
      {
        query: query.substring(0, 100),
        limit: effectiveLimit,
        keywordWeight,
        semanticWeight,
      },
      'Starting hybrid search'
    )

    try {
      // Build filter options
      const filterOptions: FTSSearchOptions & VectorSearchOptions = {
        limit: effectiveLimit * 3, // Fetch more for fusion
        workspaceId: opts.workspaceId,
        userId: opts.userId,
        types: opts.types,
        tags: opts.tags,
        dateRange: opts.dateRange,
        threshold: opts.threshold,
      }

      // Execute both searches in parallel
      const [keywordResults, semanticResults] = await Promise.all([
        this.executeKeywordSearch(query, filterOptions, keywordWeight),
        this.executeSemanticSearch(query, filterOptions, semanticWeight),
      ])

      // Combine results using RRF
      const combinedResults = this.fuseResults(
        keywordResults,
        semanticResults,
        keywordWeight,
        semanticWeight
      )

      // Sort by RRF score and limit
      const sortedResults = combinedResults
        .sort((a, b) => b.rrfScore - a.rrfScore)
        .slice(0, effectiveLimit)

      // Convert to SearchResult format
      const entries = sortedResults.map((result) => ({
        entry: result.entry,
        score: Math.min(1, result.rrfScore), // Normalize to 0-1
        highlights: result.highlights,
      }))

      const queryTimeMs = Math.round((performance.now() - startTime) * 100) / 100

      const searchResult: SearchResult = {
        entries,
        totalCount: combinedResults.length,
        queryTimeMs,
      }

      this.logger.info(
        {
          query: query.substring(0, 50),
          keywordCount: keywordResults.length,
          semanticCount: semanticResults.length,
          combinedCount: combinedResults.length,
          returnedCount: entries.length,
          queryTimeMs,
        },
        'Hybrid search completed'
      )

      return searchResult
    } catch (error) {
      const queryTimeMs = Math.round((performance.now() - startTime) * 100) / 100

      this.logger.error(
        {
          query: query.substring(0, 50),
          error: error instanceof Error ? error.message : String(error),
          queryTimeMs,
        },
        'Hybrid search failed'
      )

      throw new MemoryError('Hybrid search failed', {
        code: ErrorCode.MEMORY_RETRIEVE_FAILED,
        cause: error instanceof Error ? error : new Error(String(error)),
        details: { query: query.substring(0, 100) },
      })
    }
  }

  /**
   * Search using SearchQuery interface for compatibility
   */
  async searchWithQuery(searchQuery: SearchQuery): Promise<SearchResult> {
    // Validate search query
    const validationResult = SearchQuerySchema.safeParse(searchQuery)
    if (!validationResult.success) {
      throw new ValidationError('Invalid search query', {
        code: ErrorCode.VALIDATION_SCHEMA_FAILED,
        issues: validationResult.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
          code: issue.code,
        })),
      })
    }

    const validated = validationResult.data

    return this.search(validated.query, validated.limit, {
      threshold: validated.threshold,
      workspaceId: validated.filters?.workspaceId,
      userId: validated.filters?.userId,
      types: validated.types,
      tags: validated.filters?.tags,
      dateRange: validated.filters?.dateRange,
    })
  }

  // ===========================================================================
  // Internal Search Methods
  // ===========================================================================

  /**
   * Execute keyword search using FTS5
   */
  private async executeKeywordSearch(
    query: string,
    options: FTSSearchOptions,
    weight: number
  ): Promise<RRFScoredResult[]> {
    // Skip if weight is 0
    if (weight === 0) {
      this.logger.debug('Skipping keyword search (weight = 0)')
      return []
    }

    try {
      const results = await this.store.searchFTS(query, options)

      return results.map((result, index) => ({
        id: result.id,
        entry: result.entry,
        rrfScore: 0, // Will be calculated in fusion
        keywordRank: index + 1,
        keywordScore: result.bm25Score,
        highlights: result.highlights,
      }))
    } catch (error) {
      this.logger.warn(
        { error: error instanceof Error ? error.message : String(error) },
        'Keyword search failed, continuing with semantic only'
      )
      return []
    }
  }

  /**
   * Execute semantic search using vector similarity
   */
  private async executeSemanticSearch(
    query: string,
    options: VectorSearchOptions,
    weight: number
  ): Promise<RRFScoredResult[]> {
    // Skip if weight is 0
    if (weight === 0) {
      this.logger.debug('Skipping semantic search (weight = 0)')
      return []
    }

    try {
      // Generate embedding for query
      const embeddings = await this.embeddingProvider.embed([query])
      const queryEmbedding = embeddings[0]

      if (!queryEmbedding || queryEmbedding.length === 0) {
        this.logger.warn('Failed to generate query embedding')
        return []
      }

      const results = await this.store.searchVector(queryEmbedding, options)

      return results.map((result, index) => ({
        id: result.id,
        entry: result.entry,
        rrfScore: 0, // Will be calculated in fusion
        semanticRank: index + 1,
        semanticSimilarity: result.similarity,
      }))
    } catch (error) {
      this.logger.warn(
        { error: error instanceof Error ? error.message : String(error) },
        'Semantic search failed, continuing with keyword only'
      )
      return []
    }
  }

  // ===========================================================================
  // RRF Fusion
  // ===========================================================================

  /**
   * Combine keyword and semantic search results using RRF
   *
   * RRF Formula: score = sum(1 / (k + rank))
   *
   * @param keywordResults Results from keyword search
   * @param semanticResults Results from semantic search
   * @param keywordWeight Weight for keyword search (0-1)
   * @param semanticWeight Weight for semantic search (0-1)
   * @returns Combined and de-duplicated results
   */
  private fuseResults(
    keywordResults: RRFScoredResult[],
    semanticResults: RRFScoredResult[],
    keywordWeight: number,
    semanticWeight: number
  ): RRFScoredResult[] {
    // Handle edge cases
    if (keywordResults.length === 0 && semanticResults.length === 0) {
      return []
    }

    if (keywordResults.length === 0) {
      // Only semantic results - apply weight and return
      return semanticResults.map((result, index) => ({
        ...result,
        rrfScore: this.calculateRRFScore(index + 1) * semanticWeight,
      }))
    }

    if (semanticResults.length === 0) {
      // Only keyword results - apply weight and return
      return keywordResults.map((result, index) => ({
        ...result,
        rrfScore: this.calculateRRFScore(index + 1) * keywordWeight,
      }))
    }

    // Create map for de-duplication and fusion
    const resultMap = new Map<string, RRFScoredResult>()

    // Add keyword results
    for (const result of keywordResults) {
      const rrfScore = this.calculateRRFScore(result.keywordRank!) * keywordWeight

      resultMap.set(result.id, {
        ...result,
        rrfScore,
      })
    }

    // Add/merge semantic results
    for (const result of semanticResults) {
      const semanticRRFScore = this.calculateRRFScore(result.semanticRank!) * semanticWeight
      const existing = resultMap.get(result.id)

      if (existing) {
        // Merge: add semantic score to existing keyword score
        resultMap.set(result.id, {
          ...existing,
          rrfScore: existing.rrfScore + semanticRRFScore,
          semanticRank: result.semanticRank,
          semanticSimilarity: result.semanticSimilarity,
        })
      } else {
        // New result from semantic search only
        resultMap.set(result.id, {
          ...result,
          rrfScore: semanticRRFScore,
        })
      }
    }

    return Array.from(resultMap.values())
  }

  /**
   * Calculate RRF score for a given rank
   *
   * @param rank 1-based rank position
   * @returns RRF score
   */
  private calculateRRFScore(rank: number): number {
    return 1 / (RRF_K + rank)
  }

  // ===========================================================================
  // Utility Methods
  // ===========================================================================

  /**
   * Calculate similarity between a query and a memory entry
   * Used for re-ranking or threshold filtering
   *
   * @param queryEmbedding Query vector
   * @param entryEmbedding Entry vector
   * @returns Normalized similarity score (0-1)
   */
  calculateSimilarity(queryEmbedding: number[], entryEmbedding: number[]): number {
    const similarity = cosineSimilarity(queryEmbedding, entryEmbedding)
    return normalizeCosineSimilarity(similarity)
  }

  /**
   * Get search statistics
   */
  getStats(): {
    initialized: boolean
    embeddingDimension: number
  } {
    return {
      initialized: this.initialized,
      embeddingDimension: this.embeddingProvider.dimensions,
    }
  }
}

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Create a HybridSearchService instance
 * Prefer using dependency injection via tsyringe
 */
export function createHybridSearchService(
  store: ISQLiteStore,
  embeddingProvider: IEmbeddingProvider
): HybridSearchService {
  return new HybridSearchService(store, embeddingProvider)
}

// =============================================================================
// DI Registration
// =============================================================================

import { container } from 'tsyringe'

/**
 * Register hybrid search service with the DI container
 * @param store SQLite store instance
 * @param embeddingProvider Embedding provider instance (optional if already registered)
 */
export function registerHybridSearch(
  store: ISQLiteStore,
  embeddingProvider?: IEmbeddingProvider
): void {
  container.register(SQLITE_STORE_TOKEN, { useValue: store })

  if (embeddingProvider) {
    container.register(EMBEDDING_PROVIDER_TOKEN, { useValue: embeddingProvider })
  }

  container.registerSingleton(HybridSearchService)
  container.register(HYBRID_SEARCH_TOKEN, {
    useFactory: (c) => c.resolve(HybridSearchService),
  })
}

/**
 * Get the hybrid search service from the container
 */
export function getHybridSearchService(): HybridSearchService {
  return container.resolve(HybridSearchService)
}
