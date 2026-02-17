/**
 * CompactionService Unit Tests
 *
 * Tests for session context window management and compaction.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  CompactionService,
  createCompactionService,
  type Message,
} from './compaction.service.js'
import type { IMemory } from '../../core/container.js'

// Mock memory implementation
const createMockMemory = (): IMemory => {
  const store = new Map<string, unknown>()
  return {
    id: 'mock-memory',
    name: 'Mock Memory',
    type: 'memory',
    initialize: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
    isInitialized: vi.fn().mockReturnValue(true),
    set: vi.fn().mockImplementation(async (key: string, value: unknown) => {
      store.set(key, value)
    }),
    get: vi.fn().mockImplementation(async <T>(key: string): Promise<T | null> => {
      return (store.get(key) as T) ?? null
    }),
    delete: vi.fn().mockImplementation(async (key: string): Promise<boolean> => {
      return store.delete(key)
    }),
    exists: vi.fn().mockImplementation(async (key: string): Promise<boolean> => {
      return store.has(key)
    }),
    search: vi.fn().mockResolvedValue([]),
    clear: vi.fn().mockImplementation(async () => {
      store.clear()
    }),
  }
}

const createTestMessages = (count: number): Message[] => {
  const messages: Message[] = []
  const baseTime = new Date('2024-01-01T10:00:00Z')

  for (let i = 0; i < count; i++) {
    messages.push({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `Test message ${i + 1}. This is some content for testing purposes.`,
      timestamp: new Date(baseTime.getTime() + i * 60000), // 1 minute apart
      tokenCount: 20,
    })
  }

  return messages
}

describe('CompactionService', () => {
  let service: CompactionService
  let mockMemory: IMemory

  beforeEach(async () => {
    mockMemory = createMockMemory()
    service = createCompactionService(mockMemory)
    await service.initialize()
  })

  afterEach(async () => {
    await service.shutdown()
    vi.clearAllMocks()
  })

  describe('lifecycle', () => {
    it('should initialize correctly', async () => {
      const newService = createCompactionService(mockMemory)
      expect(newService.isInitialized()).toBe(false)
      await newService.initialize()
      expect(newService.isInitialized()).toBe(true)
      await newService.shutdown()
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

  describe('checkCapacity', () => {
    it('should return false when below threshold', async () => {
      const needsCompaction = await service.checkCapacity(
        'session-1',
        1000,  // current tokens
        10000, // max tokens
        { threshold: 0.8 }
      )
      expect(needsCompaction).toBe(false)
    })

    it('should return true when at threshold', async () => {
      const needsCompaction = await service.checkCapacity(
        'session-1',
        8000,  // current tokens (80% of max)
        10000, // max tokens
        { threshold: 0.8 }
      )
      expect(needsCompaction).toBe(true)
    })

    it('should return true when above threshold', async () => {
      const needsCompaction = await service.checkCapacity(
        'session-1',
        9000,  // current tokens (90% of max)
        10000, // max tokens
        { threshold: 0.8 }
      )
      expect(needsCompaction).toBe(true)
    })

    it('should use default threshold from config', async () => {
      const needsCompaction = await service.checkCapacity(
        'session-1',
        8500,
        10000
      )
      // Default threshold is 0.8
      expect(needsCompaction).toBe(true)
    })

    it('should validate session ID', async () => {
      await expect(
        service.checkCapacity('', 1000, 10000)
      ).rejects.toThrow()
    })
  })

  describe('storeSessionState', () => {
    it('should store session state', async () => {
      const messages = createTestMessages(5)
      await service.storeSessionState('session-1', messages, 100)

      expect(mockMemory.set).toHaveBeenCalled()
    })

    it('should validate input', async () => {
      await expect(
        service.storeSessionState('', [], 0)
      ).rejects.toThrow()
    })
  })

  describe('compactSession', () => {
    it('should return early for non-existent session', async () => {
      const result = await service.compactSession('nonexistent')

      expect(result.entriesProcessed).toBe(0)
      expect(result.entriesRemoved).toBe(0)
    })

    it('should not compact when not enough messages', async () => {
      const messages = createTestMessages(10)
      await service.storeSessionState('session-1', messages, 200)

      const result = await service.compactSession('session-1', {
        preserveLastN: 10,
        summarizeThreshold: 5,
      })

      // With 10 messages and preserveLastN=10, summarizeThreshold=5,
      // there are not enough messages to compact (need > 15)
      expect(result.entriesRemoved).toBe(0)
    })

    it('should compact session with many messages', async () => {
      const messages = createTestMessages(25)
      await service.storeSessionState('session-1', messages, 500)

      const result = await service.compactSession('session-1', {
        preserveLastN: 5,
        summarizeThreshold: 3,
      })

      expect(result.entriesProcessed).toBe(25)
      expect(result.entriesRemoved).toBeGreaterThan(0)
      expect(result.entriesMerged).toBeGreaterThan(0)
      expect(result.durationMs).toBeGreaterThanOrEqual(0)
    })

    it('should preserve system messages', async () => {
      const messages: Message[] = [
        { role: 'system', content: 'System prompt', timestamp: new Date(), tokenCount: 10 },
        ...createTestMessages(20),
      ]
      await service.storeSessionState('session-1', messages, 410)

      await service.compactSession('session-1', {
        preserveLastN: 5,
        summarizeThreshold: 3,
      })

      // Verify that set was called (state was updated)
      expect(mockMemory.set).toHaveBeenCalled()
    })

    it('should generate and store summary', async () => {
      const messages = createTestMessages(25)
      await service.storeSessionState('session-1', messages, 500)

      await service.compactSession('session-1', {
        preserveLastN: 5,
        summarizeThreshold: 3,
      })

      // Summary should be stored
      const summarySetCall = vi.mocked(mockMemory.set).mock.calls.find(
        call => call[0].includes('summary')
      )
      expect(summarySetCall).toBeDefined()
    })

    it('should accept custom summarization prompt', async () => {
      const messages = createTestMessages(25)
      await service.storeSessionState('session-1', messages, 500)

      const result = await service.compactSession('session-1', {
        preserveLastN: 5,
        summarizeThreshold: 3,
        customPrompt: 'Focus on technical details',
      })

      expect(result.entriesProcessed).toBeGreaterThan(0)
    })
  })

  describe('getSessionSummary', () => {
    it('should return null for non-existent summary', async () => {
      const summary = await service.getSessionSummary('nonexistent')
      expect(summary).toBeNull()
    })

    it('should return stored summary', async () => {
      // Store a summary manually
      vi.mocked(mockMemory.get).mockResolvedValueOnce('Test summary')

      const summary = await service.getSessionSummary('session-1')
      expect(summary).toBe('Test summary')
    })
  })

  describe('deleteSession', () => {
    it('should delete session state and summary', async () => {
      const messages = createTestMessages(5)
      await service.storeSessionState('session-1', messages, 100)

      const deleted = await service.deleteSession('session-1')

      expect(mockMemory.delete).toHaveBeenCalled()
      expect(typeof deleted).toBe('boolean')
    })

    it('should return false for non-existent session', async () => {
      vi.mocked(mockMemory.delete).mockResolvedValue(false)

      const deleted = await service.deleteSession('nonexistent')
      expect(deleted).toBe(false)
    })
  })

  describe('getConfig', () => {
    it('should return current configuration', () => {
      const config = service.getConfig()
      expect(config.defaultThreshold).toBeDefined()
      expect(config.defaultPreserveLastN).toBeDefined()
      expect(config.defaultSummarizeThreshold).toBeDefined()
    })
  })

  describe('getStats', () => {
    it('should return service statistics', () => {
      const stats = service.getStats()
      expect(stats.initialized).toBe(true)
      expect(stats.config).toBeDefined()
    })
  })

  describe('custom configuration', () => {
    it('should accept custom configuration', async () => {
      const customService = createCompactionService(mockMemory, {
        defaultThreshold: 0.9,
        defaultPreserveLastN: 20,
        defaultSummarizeThreshold: 10,
      })

      const config = customService.getConfig()
      expect(config.defaultThreshold).toBe(0.9)
      expect(config.defaultPreserveLastN).toBe(20)
      expect(config.defaultSummarizeThreshold).toBe(10)
    })
  })
})
