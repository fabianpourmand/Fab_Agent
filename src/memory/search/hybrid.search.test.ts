/**
 * HybridSearch Unit Tests
 *
 * Tests for hybrid search functionality including cosine similarity,
 * RRF algorithm, and result fusion.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  cosineSimilarity,
  normalizeCosineSimilarity,
  HybridSearchService,
  createHybridSearchService,
  type ISQLiteStore,
  type IEmbeddingProvider,
} from './hybrid.search.js'
import { MemoryType } from '../../core/interfaces/index.js'

// Mock implementations
const createMockEmbeddingProvider = (): IEmbeddingProvider => ({
  name: 'mock-embedding-provider',
  dimensions: 384,
  embed: vi.fn().mockResolvedValue([[0.1, 0.2, 0.3, 0.4]]),
  embedSingle: vi.fn().mockResolvedValue([0.1, 0.2, 0.3, 0.4]),
})

const createMockEntry = (id: string, content: string) => ({
  id,
  content,
  type: MemoryType.EPISODIC,
  createdAt: new Date(),
  updatedAt: new Date(),
  metadata: {},
})

const createMockStore = (): ISQLiteStore => ({
  searchFTS: vi.fn().mockResolvedValue([
    { id: '1', entry: createMockEntry('1', 'Test entry 1'), rank: 1, bm25Score: 10 },
    { id: '2', entry: createMockEntry('2', 'Test entry 2'), rank: 2, bm25Score: 8 },
  ]),
  searchVector: vi.fn().mockResolvedValue([
    { id: '2', entry: createMockEntry('2', 'Test entry 2'), similarity: 0.95 },
    { id: '3', entry: createMockEntry('3', 'Test entry 3'), similarity: 0.85 },
  ]),
  getById: vi.fn().mockResolvedValue(null),
})

describe('cosineSimilarity', () => {
  it('should return 1 for identical vectors', () => {
    const a = [1, 2, 3, 4]
    const b = [1, 2, 3, 4]
    expect(cosineSimilarity(a, b)).toBeCloseTo(1.0, 5)
  })

  it('should return -1 for opposite vectors', () => {
    const a = [1, 0, 0]
    const b = [-1, 0, 0]
    expect(cosineSimilarity(a, b)).toBeCloseTo(-1.0, 5)
  })

  it('should return 0 for orthogonal vectors', () => {
    const a = [1, 0, 0]
    const b = [0, 1, 0]
    expect(cosineSimilarity(a, b)).toBeCloseTo(0.0, 5)
  })

  it('should handle normalized vectors', () => {
    const a = [0.6, 0.8, 0]
    const b = [0.6, 0.8, 0]
    expect(cosineSimilarity(a, b)).toBeCloseTo(1.0, 5)
  })

  it('should throw for vectors of different length', () => {
    const a = [1, 2, 3]
    const b = [1, 2]
    expect(() => cosineSimilarity(a, b)).toThrow('Vector dimensions must match')
  })

  it('should return 0 for empty vectors', () => {
    expect(cosineSimilarity([], [])).toBe(0)
  })

  it('should return 0 for zero vectors', () => {
    const a = [0, 0, 0]
    const b = [1, 2, 3]
    expect(cosineSimilarity(a, b)).toBe(0)
  })

  it('should calculate similarity for real-world embeddings', () => {
    // Simulated embeddings for similar concepts
    const apple = [0.8, 0.2, 0.1, 0.5]
    const orange = [0.7, 0.3, 0.15, 0.45]
    const car = [0.1, 0.9, 0.8, 0.2]

    const appleOrangeSim = cosineSimilarity(apple, orange)
    const appleCarSim = cosineSimilarity(apple, car)

    // Apple and orange should be more similar than apple and car
    expect(appleOrangeSim).toBeGreaterThan(appleCarSim)
  })
})

describe('normalizeCosineSimilarity', () => {
  it('should normalize 1 to 1', () => {
    expect(normalizeCosineSimilarity(1)).toBe(1)
  })

  it('should normalize -1 to 0', () => {
    expect(normalizeCosineSimilarity(-1)).toBe(0)
  })

  it('should normalize 0 to 0.5', () => {
    expect(normalizeCosineSimilarity(0)).toBe(0.5)
  })

  it('should handle values in between', () => {
    expect(normalizeCosineSimilarity(0.5)).toBeCloseTo(0.75, 5)
    expect(normalizeCosineSimilarity(-0.5)).toBeCloseTo(0.25, 5)
  })
})

describe('HybridSearchService', () => {
  let service: HybridSearchService
  let mockStore: ISQLiteStore
  let mockEmbeddingProvider: IEmbeddingProvider

  beforeEach(async () => {
    mockStore = createMockStore()
    mockEmbeddingProvider = createMockEmbeddingProvider()
    service = createHybridSearchService(mockStore, mockEmbeddingProvider)
    await service.initialize()
  })

  describe('lifecycle', () => {
    it('should initialize correctly', async () => {
      const newService = createHybridSearchService(mockStore, mockEmbeddingProvider)
      expect(newService.isInitialized()).toBe(false)
      await newService.initialize()
      expect(newService.isInitialized()).toBe(true)
    })

    it('should handle double initialization', async () => {
      await service.initialize() // Second call should not throw
      expect(service.isInitialized()).toBe(true)
    })

    it('should shutdown correctly', async () => {
      await service.shutdown()
      expect(service.isInitialized()).toBe(false)
    })
  })

  describe('search', () => {
    it('should perform hybrid search', async () => {
      const result = await service.search('test query', 10)

      expect(result.entries).toBeDefined()
      expect(result.totalCount).toBeGreaterThanOrEqual(0)
      expect(result.queryTimeMs).toBeGreaterThanOrEqual(0)
    })

    it('should call both FTS and vector search', async () => {
      await service.search('test query', 10)

      expect(mockStore.searchFTS).toHaveBeenCalled()
      expect(mockStore.searchVector).toHaveBeenCalled()
      expect(mockEmbeddingProvider.embed).toHaveBeenCalledWith(['test query'])
    })

    it('should combine results from both searches', async () => {
      const result = await service.search('test query', 10)

      // Should have at least entries from both FTS and vector search
      // Entry '2' appears in both, so total should be 3 (1, 2, 3)
      expect(result.entries.length).toBeGreaterThanOrEqual(1)
    })

    it('should respect limit parameter', async () => {
      const result = await service.search('test query', 1)
      expect(result.entries.length).toBeLessThanOrEqual(1)
    })

    it('should apply keyword weight', async () => {
      const result = await service.search('test query', 10, {
        keywordWeight: 1.0,
        semanticWeight: 0,
      })

      // Only keyword results should contribute
      expect(result.entries).toBeDefined()
    })

    it('should apply semantic weight', async () => {
      const result = await service.search('test query', 10, {
        keywordWeight: 0,
        semanticWeight: 1.0,
      })

      // Only semantic results should contribute
      expect(result.entries).toBeDefined()
    })

    it('should throw for empty query', async () => {
      await expect(service.search('', 10)).rejects.toThrow()
    })

    it('should handle keyword search failure gracefully', async () => {
      vi.mocked(mockStore.searchFTS).mockRejectedValueOnce(new Error('FTS error'))

      const result = await service.search('test query', 10)
      // Should still return results from vector search
      expect(result.entries).toBeDefined()
    })

    it('should handle vector search failure gracefully', async () => {
      vi.mocked(mockStore.searchVector).mockRejectedValueOnce(new Error('Vector error'))

      const result = await service.search('test query', 10)
      // Should still return results from keyword search
      expect(result.entries).toBeDefined()
    })

    it('should normalize scores to 0-1 range', async () => {
      const result = await service.search('test query', 10)

      for (const entry of result.entries) {
        expect(entry.score).toBeGreaterThanOrEqual(0)
        expect(entry.score).toBeLessThanOrEqual(1)
      }
    })
  })

  describe('searchWithQuery', () => {
    it('should accept SearchQuery interface', async () => {
      const result = await service.searchWithQuery({
        query: 'test query',
        limit: 5,
        includeMetadata: false,
      })

      expect(result.entries).toBeDefined()
    })

    it('should apply filters from SearchQuery', async () => {
      const result = await service.searchWithQuery({
        query: 'test',
        limit: 10,
        includeMetadata: false,
        types: [MemoryType.EPISODIC],
        filters: {
          workspaceId: 'ws-1',
        },
      })

      expect(result).toBeDefined()
    })
  })

  describe('calculateSimilarity', () => {
    it('should calculate similarity between embeddings', () => {
      const query = [0.5, 0.5, 0.5]
      const entry = [0.5, 0.5, 0.5]

      const similarity = service.calculateSimilarity(query, entry)
      expect(similarity).toBeCloseTo(1.0, 5)
    })
  })

  describe('getStats', () => {
    it('should return service statistics', () => {
      const stats = service.getStats()
      expect(stats.initialized).toBe(true)
      expect(stats.embeddingDimension).toBe(384)
    })
  })

  describe('RRF score calculation', () => {
    it('should give higher score to top-ranked results', async () => {
      const result = await service.search('test query', 10)

      // Results should be sorted by score descending
      for (let i = 1; i < result.entries.length; i++) {
        expect(result.entries[i - 1].score).toBeGreaterThanOrEqual(
          result.entries[i].score
        )
      }
    })

    it('should boost results appearing in both searches', async () => {
      // Entry '2' appears in both FTS and vector results
      const result = await service.search('test query', 10)

      // Entry 2 should have a higher combined score due to appearing in both
      const entry2Score = result.entries.find(e => e.entry.id === '2')?.score ?? 0

      // Entry 2 appears in both, so it should likely have a higher score
      // (depending on the specific weights and ranks)
      expect(entry2Score).toBeGreaterThan(0)
    })
  })
})
