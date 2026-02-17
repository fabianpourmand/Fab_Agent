/**
 * InMemoryKVStore Unit Tests
 *
 * Tests for in-memory key-value store including CRUD operations,
 * TTL, namespacing, tags, and text search.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { InMemoryKVStore, createInMemoryKVStore } from './in-memory.store.js'

describe('InMemoryKVStore', () => {
  let store: InMemoryKVStore

  beforeEach(async () => {
    store = createInMemoryKVStore({ enableTTL: false })
    await store.initialize()
  })

  afterEach(async () => {
    await store.shutdown()
  })

  describe('constructor', () => {
    it('should create store with default config', () => {
      const defaultStore = createInMemoryKVStore()
      expect(defaultStore.id).toBe('in-memory-kv-store')
      expect(defaultStore.name).toBe('In-Memory KV Store')
      expect(defaultStore.type).toBe('memory')
    })

    it('should accept custom config', () => {
      const customStore = createInMemoryKVStore({
        enableTTL: false,
        sweepInterval: 30000,
      })
      expect(customStore).toBeDefined()
    })
  })

  describe('lifecycle', () => {
    it('should initialize correctly', async () => {
      const newStore = createInMemoryKVStore()
      expect(newStore.isInitialized()).toBe(false)
      await newStore.initialize()
      expect(newStore.isInitialized()).toBe(true)
      await newStore.shutdown()
    })

    it('should handle double initialization', async () => {
      const newStore = createInMemoryKVStore()
      await newStore.initialize()
      await newStore.initialize() // Should not throw
      expect(newStore.isInitialized()).toBe(true)
      await newStore.shutdown()
    })

    it('should shutdown correctly', async () => {
      const newStore = createInMemoryKVStore()
      await newStore.initialize()
      await newStore.shutdown()
      expect(newStore.isInitialized()).toBe(false)
    })
  })

  describe('set/get', () => {
    it('should store and retrieve string value', async () => {
      await store.set('key1', 'value1')
      const value = await store.get<string>('key1')
      expect(value).toBe('value1')
    })

    it('should store and retrieve object value', async () => {
      const obj = { foo: 'bar', count: 42 }
      await store.set('key1', obj)
      const value = await store.get<typeof obj>('key1')
      expect(value).toEqual(obj)
    })

    it('should store and retrieve array value', async () => {
      const arr = [1, 2, 3, 'four']
      await store.set('key1', arr)
      const value = await store.get<typeof arr>('key1')
      expect(value).toEqual(arr)
    })

    it('should return null for non-existent key', async () => {
      const value = await store.get('nonexistent')
      expect(value).toBeNull()
    })

    it('should overwrite existing value', async () => {
      await store.set('key1', 'value1')
      await store.set('key1', 'value2')
      const value = await store.get<string>('key1')
      expect(value).toBe('value2')
    })

    it('should store with namespace', async () => {
      await store.set('key1', 'value1', { namespace: 'ns1' })
      const value = await store.get<string>('key1')
      expect(value).toBe('value1')
    })

    it('should store with tags', async () => {
      await store.set('key1', 'value1', { tags: ['tag1', 'tag2'] })
      const value = await store.get<string>('key1')
      expect(value).toBe('value1')
    })
  })

  describe('TTL', () => {
    beforeEach(async () => {
      await store.shutdown()
      store = createInMemoryKVStore({ enableTTL: true, sweepInterval: 100000 })
      await store.initialize()
    })

    it('should expire entry after TTL', async () => {
      vi.useFakeTimers()

      await store.set('key1', 'value1', { ttl: 1 }) // 1 second TTL

      // Value should exist immediately
      let value = await store.get<string>('key1')
      expect(value).toBe('value1')

      // Advance time past TTL
      vi.advanceTimersByTime(2000)

      // Value should be expired
      value = await store.get<string>('key1')
      expect(value).toBeNull()

      vi.useRealTimers()
    })

    it('should not expire entry before TTL', async () => {
      vi.useFakeTimers()

      await store.set('key1', 'value1', { ttl: 10 }) // 10 second TTL

      // Advance time but not past TTL
      vi.advanceTimersByTime(5000)

      // Value should still exist
      const value = await store.get<string>('key1')
      expect(value).toBe('value1')

      vi.useRealTimers()
    })
  })

  describe('delete', () => {
    it('should delete existing key', async () => {
      await store.set('key1', 'value1')
      const deleted = await store.delete('key1')
      expect(deleted).toBe(true)

      const value = await store.get('key1')
      expect(value).toBeNull()
    })

    it('should return false for non-existent key', async () => {
      const deleted = await store.delete('nonexistent')
      expect(deleted).toBe(false)
    })
  })

  describe('exists', () => {
    it('should return true for existing key', async () => {
      await store.set('key1', 'value1')
      const exists = await store.exists('key1')
      expect(exists).toBe(true)
    })

    it('should return false for non-existent key', async () => {
      const exists = await store.exists('nonexistent')
      expect(exists).toBe(false)
    })

    it('should return false for expired key', async () => {
      vi.useFakeTimers()

      await store.set('key1', 'value1', { ttl: 1 })
      vi.advanceTimersByTime(2000)

      const exists = await store.exists('key1')
      expect(exists).toBe(false)

      vi.useRealTimers()
    })
  })

  describe('search', () => {
    beforeEach(async () => {
      await store.set('user:1', { name: 'Alice', email: 'alice@example.com' }, {
        namespace: 'users',
        tags: ['admin']
      })
      await store.set('user:2', { name: 'Bob', email: 'bob@example.com' }, {
        namespace: 'users',
        tags: ['user']
      })
      await store.set('post:1', { title: 'Hello World', author: 'Alice' }, {
        namespace: 'posts',
        tags: ['published']
      })
    })

    it('should search by text', async () => {
      const results = await store.search({ text: 'Alice' })
      expect(results.length).toBe(2) // user:1 and post:1
    })

    it('should search by namespace', async () => {
      const results = await store.search({ namespace: 'users' })
      expect(results.length).toBe(2)
    })

    it('should search by tags', async () => {
      const results = await store.search({ tags: ['admin'] })
      expect(results.length).toBe(1)
      expect((results[0].value as { name: string }).name).toBe('Alice')
    })

    it('should search by multiple tags (any match)', async () => {
      const results = await store.search({ tags: ['admin', 'published'] })
      expect(results.length).toBe(2)
    })

    it('should combine namespace and text search', async () => {
      const results = await store.search({ namespace: 'users', text: 'Alice' })
      expect(results.length).toBe(1)
    })

    it('should apply offset', async () => {
      const allResults = await store.search({})
      const offsetResults = await store.search({ offset: 1 })
      expect(offsetResults.length).toBe(allResults.length - 1)
    })

    it('should apply limit', async () => {
      const results = await store.search({ limit: 1 })
      expect(results.length).toBe(1)
    })

    it('should sort by score descending', async () => {
      const results = await store.search({ text: 'Alice' })
      for (let i = 1; i < results.length; i++) {
        expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score ?? 0)
      }
    })

    it('should return empty array for no matches', async () => {
      const results = await store.search({ text: 'NonexistentTerm' })
      expect(results).toHaveLength(0)
    })
  })

  describe('clear', () => {
    it('should remove all entries', async () => {
      await store.set('key1', 'value1')
      await store.set('key2', 'value2')

      await store.clear()

      expect(await store.get('key1')).toBeNull()
      expect(await store.get('key2')).toBeNull()
      expect(store.size()).toBe(0)
    })
  })

  describe('size', () => {
    it('should return correct count', async () => {
      expect(store.size()).toBe(0)

      await store.set('key1', 'value1')
      expect(store.size()).toBe(1)

      await store.set('key2', 'value2')
      expect(store.size()).toBe(2)
    })

    it('should not count expired entries', async () => {
      vi.useFakeTimers()

      await store.set('key1', 'value1', { ttl: 1 })
      await store.set('key2', 'value2') // No TTL

      expect(store.size()).toBe(2)

      vi.advanceTimersByTime(2000)

      expect(store.size()).toBe(1)

      vi.useRealTimers()
    })
  })
})
