/**
 * MessageBus Unit Tests
 *
 * Tests for publish/subscribe, wildcards, middleware, and request-response patterns.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { MessageBus, EventTypes, type Event } from './message-bus.js'

describe('MessageBus', () => {
  let bus: MessageBus

  beforeEach(() => {
    bus = new MessageBus()
    bus.enablePayloadValidation(false) // Disable for easier testing
  })

  afterEach(async () => {
    await bus.shutdown()
  })

  describe('emit/subscribe', () => {
    it('should emit and receive events', async () => {
      const handler = vi.fn()
      bus.subscribe('test.event', handler)

      await bus.emit('test.event', { data: 'test' })

      expect(handler).toHaveBeenCalledTimes(1)
      expect(handler.mock.calls[0][0].payload).toEqual({ data: 'test' })
    })

    it('should include event metadata', async () => {
      const handler = vi.fn()
      bus.subscribe('test.event', handler)

      await bus.emit('test.event', { data: 'test' }, {
        correlationId: 'corr-123',
        source: 'test-source',
      })

      const event = handler.mock.calls[0][0] as Event
      expect(event.eventId).toBeDefined()
      expect(event.timestamp).toBeDefined()
      expect(event.correlationId).toBe('corr-123')
      expect(event.source).toBe('test-source')
    })

    it('should support multiple subscribers', async () => {
      const handler1 = vi.fn()
      const handler2 = vi.fn()

      bus.subscribe('test.event', handler1)
      bus.subscribe('test.event', handler2)

      await bus.emit('test.event', { data: 'test' })

      expect(handler1).toHaveBeenCalledTimes(1)
      expect(handler2).toHaveBeenCalledTimes(1)
    })

    it('should not receive events after unsubscribe', async () => {
      const handler = vi.fn()
      const subId = bus.subscribe('test.event', handler)

      bus.unsubscribe(subId)
      await bus.emit('test.event', { data: 'test' })

      expect(handler).not.toHaveBeenCalled()
    })

    it('should handle async handlers', async () => {
      let result = ''
      const handler = vi.fn().mockImplementation(async () => {
        await new Promise(resolve => setTimeout(resolve, 10))
        result = 'completed'
      })

      bus.subscribe('test.event', handler)
      await bus.emit('test.event', {})

      expect(result).toBe('completed')
    })
  })

  describe('once', () => {
    it('should only fire handler once', async () => {
      const handler = vi.fn()
      bus.once('test.event', handler)

      await bus.emit('test.event', { count: 1 })
      await bus.emit('test.event', { count: 2 })

      expect(handler).toHaveBeenCalledTimes(1)
    })
  })

  describe('wildcard subscriptions', () => {
    it('should match prefix wildcards', async () => {
      const handler = vi.fn()
      bus.subscribe('tool.*', handler)

      await bus.emit('tool.executing', { tool: 'test' })
      await bus.emit('tool.completed', { tool: 'test' })

      expect(handler).toHaveBeenCalledTimes(2)
    })

    it('should match suffix wildcards', async () => {
      const handler = vi.fn()
      bus.subscribe('*.completed', handler)

      await bus.emit('tool.completed', {})
      await bus.emit('memory.completed', {})

      expect(handler).toHaveBeenCalledTimes(2)
    })

    it('should match global wildcard', async () => {
      const handler = vi.fn()
      bus.subscribe('*', handler)

      await bus.emit('any.event', {})
      await bus.emit('another.event', {})

      expect(handler).toHaveBeenCalledTimes(2)
    })

    it('should not match unrelated events', async () => {
      const handler = vi.fn()
      bus.subscribe('tool.*', handler)

      await bus.emit('memory.stored', {})

      expect(handler).not.toHaveBeenCalled()
    })
  })

  describe('unsubscribeAll', () => {
    it('should unsubscribe all handlers', async () => {
      const handler1 = vi.fn()
      const handler2 = vi.fn()

      bus.subscribe('event1', handler1)
      bus.subscribe('event2', handler2)

      bus.unsubscribeAll()

      await bus.emit('event1', {})
      await bus.emit('event2', {})

      expect(handler1).not.toHaveBeenCalled()
      expect(handler2).not.toHaveBeenCalled()
    })

    it('should unsubscribe handlers for specific pattern', async () => {
      const handler1 = vi.fn()
      const handler2 = vi.fn()

      bus.subscribe('event1', handler1)
      bus.subscribe('event2', handler2)

      bus.unsubscribeAll('event1')

      await bus.emit('event1', {})
      await bus.emit('event2', {})

      expect(handler1).not.toHaveBeenCalled()
      expect(handler2).toHaveBeenCalled()
    })
  })

  describe('middleware', () => {
    it('should apply middleware before handlers', async () => {
      const order: string[] = []

      bus.use('*', async (_event, next) => {
        order.push('middleware')
        await next()
      })

      bus.subscribe('test.event', () => {
        order.push('handler')
      })

      await bus.emit('test.event', {})

      expect(order).toEqual(['middleware', 'handler'])
    })

    it('should support middleware chain', async () => {
      const order: string[] = []

      bus.use('*', async (_event, next) => {
        order.push('middleware1')
        await next()
      })

      bus.use('*', async (_event, next) => {
        order.push('middleware2')
        await next()
      })

      bus.subscribe('test.event', () => {
        order.push('handler')
      })

      await bus.emit('test.event', {})

      expect(order).toEqual(['middleware1', 'middleware2', 'handler'])
    })

    it('should respect middleware priority', async () => {
      const order: string[] = []

      bus.use('*', async (_event, next) => {
        order.push('low')
        await next()
      }, 0) // Low priority

      bus.use('*', async (_event, next) => {
        order.push('high')
        await next()
      }, 10) // High priority

      bus.subscribe('test.event', () => {
        order.push('handler')
      })

      await bus.emit('test.event', {})

      expect(order).toEqual(['high', 'low', 'handler'])
    })

    it('should filter middleware by pattern', async () => {
      const handler = vi.fn()

      bus.use('tool.*', async (_event, next) => {
        handler()
        await next()
      })

      await bus.emit('memory.stored', {})
      expect(handler).not.toHaveBeenCalled()

      await bus.emit('tool.executing', {})
      expect(handler).toHaveBeenCalled()
    })

    it('should remove middleware', () => {
      bus.use('*', async (_event, next) => {
        await next()
      })

      const removed = bus.removeMiddleware('*')
      expect(removed).toBe(true)
    })

    it('should clear all middleware', () => {
      bus.use('*', async (_event, next) => {
        await next()
      })
      bus.use('tool.*', async (_event, next) => {
        await next()
      })

      bus.clearMiddleware()

      const stats = bus.getStats()
      expect(stats.middlewareCount).toBe(0)
    })
  })

  describe('event history', () => {
    it('should record events in history', async () => {
      bus.enableHistory(true)
      await bus.emit('test.event', { data: 1 })
      await bus.emit('test.event', { data: 2 })

      const history = bus.getHistory()
      expect(history).toHaveLength(2)
    })

    it('should filter history by type', async () => {
      bus.enableHistory(true)
      await bus.emit('type.a', {})
      await bus.emit('type.b', {})

      const history = bus.getHistoryByType('type.a')
      expect(history).toHaveLength(1)
    })

    it('should filter history by correlation ID', async () => {
      bus.enableHistory(true)
      await bus.emit('event', {}, { correlationId: 'corr-1' })
      await bus.emit('event', {}, { correlationId: 'corr-2' })

      const history = bus.getHistoryByCorrelationId('corr-1')
      expect(history).toHaveLength(1)
    })

    it('should filter history by timestamp', async () => {
      bus.enableHistory(true)
      const before = Date.now()
      await bus.emit('event', {})

      const history = bus.getHistorySince(before)
      expect(history.length).toBeGreaterThanOrEqual(1)
    })

    it('should respect max history size', async () => {
      bus.setMaxHistorySize(5)
      bus.enableHistory(true)

      for (let i = 0; i < 10; i++) {
        await bus.emit('event', { i })
      }

      const history = bus.getHistory()
      expect(history).toHaveLength(5)
    })

    it('should clear history', async () => {
      bus.enableHistory(true)
      await bus.emit('event', {})
      bus.clearHistory()

      expect(bus.getHistory()).toHaveLength(0)
    })

    it('should not record when history disabled', async () => {
      bus.enableHistory(false)
      await bus.emit('event', {})

      expect(bus.getHistory()).toHaveLength(0)
    })
  })

  describe('replay', () => {
    it('should replay events', async () => {
      bus.enableHistory(true)
      await bus.emit('event.a', { a: 1 })
      await bus.emit('event.b', { b: 2 })

      const history = bus.getHistory()
      const handler = vi.fn()
      bus.subscribe('event.*', handler)

      await bus.replay(history)

      expect(handler).toHaveBeenCalledTimes(2)
    })
  })

  describe('request/respond', () => {
    it('should support request-response pattern', async () => {
      // Set up responder
      bus.subscribe('request.event', async (event) => {
        await bus.respond(event, 'response.event', { result: 'success' })
      })

      const response = await bus.request<{ query: string }, { result: string }>(
        'request.event',
        { query: 'test' },
        'response.event',
        5000
      )

      expect(response.payload.result).toBe('success')
    })

    it('should timeout if no response', async () => {
      await expect(
        bus.request('request.event', {}, 'response.event', 100)
      ).rejects.toThrow('timeout')
    })

    it('should match by correlation ID', async () => {
      // Set up responder that responds with same correlation ID
      bus.subscribe('request.event', async (event) => {
        await bus.respond(event, 'response.event', { id: event.correlationId })
      })

      const response = await bus.request<{}, { id?: string }>(
        'request.event',
        {},
        'response.event',
        5000,
        { correlationId: 'test-corr-id' }
      )

      expect(response.correlationId).toBe('test-corr-id')
    })
  })

  describe('getStats', () => {
    it('should return statistics', async () => {
      bus.subscribe('event1', () => {})
      bus.subscribe('event2', () => {})
      bus.subscribe('wildcard.*', () => {})
      bus.use('*', async (_event, next) => { await next() })

      const stats = bus.getStats()

      expect(stats.subscriptionCount).toBe(2)
      expect(stats.wildcardSubscriptionCount).toBe(1)
      expect(stats.middlewareCount).toBe(1)
    })
  })

  describe('listSubscriptions', () => {
    it('should list all subscriptions', () => {
      bus.subscribe('event1', () => {})
      bus.subscribe('wildcard.*', () => {})
      bus.once('event2', () => {})

      const subscriptions = bus.listSubscriptions()

      expect(subscriptions.length).toBe(3)
      expect(subscriptions.some(s => s.pattern === 'event1')).toBe(true)
      expect(subscriptions.some(s => s.pattern === 'wildcard.*')).toBe(true)
      expect(subscriptions.some(s => s.once)).toBe(true)
    })
  })

  describe('shutdown', () => {
    it('should cancel pending requests', async () => {
      const requestPromise = bus.request('request', {}, 'response', 60000)

      await bus.shutdown()

      await expect(requestPromise).rejects.toThrow('shutting down')
    })

    it('should clear all subscriptions', async () => {
      bus.subscribe('event', () => {})
      await bus.shutdown()

      const stats = bus.getStats()
      expect(stats.subscriptionCount).toBe(0)
    })
  })

  describe('payload validation', () => {
    it('should validate known event payloads', async () => {
      bus.enablePayloadValidation(true)

      // This should throw because the payload doesn't match the schema
      await expect(
        bus.emit(EventTypes.MESSAGE_INCOMING, { invalid: true } as never)
      ).rejects.toThrow('Invalid payload')
    })

    it('should allow unknown event types', async () => {
      bus.enablePayloadValidation(true)

      // Custom events should be allowed
      await expect(
        bus.emit('custom.event', { anything: 'goes' })
      ).resolves.not.toThrow()
    })
  })

  describe('error handling', () => {
    it('should continue processing after handler error', async () => {
      const handler1 = vi.fn().mockImplementation(() => {
        throw new Error('Handler error')
      })
      const handler2 = vi.fn()

      bus.subscribe('event', handler1)
      bus.subscribe('event', handler2)

      await bus.emit('event', {})

      // Both handlers should have been called
      expect(handler1).toHaveBeenCalled()
      expect(handler2).toHaveBeenCalled()
    })
  })
})
