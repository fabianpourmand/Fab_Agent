/**
 * HeartbeatService Unit Tests
 *
 * Tests for interval-based heartbeat management.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { HeartbeatService } from './heartbeat.service.js'

describe('HeartbeatService', () => {
  let service: HeartbeatService

  beforeEach(() => {
    vi.useFakeTimers()
    service = new HeartbeatService()
  })

  afterEach(() => {
    service.stopAll()
    vi.useRealTimers()
  })

  describe('register', () => {
    it('should register a heartbeat', () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      expect(service.listNames()).toContain('test')
    })

    it('should call handler at specified interval', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      // Advance time by 1 second
      await vi.advanceTimersByTimeAsync(1000)
      expect(handler).toHaveBeenCalledTimes(1)

      // Advance by another second
      await vi.advanceTimersByTimeAsync(1000)
      expect(handler).toHaveBeenCalledTimes(2)
    })

    it('should pass heartbeat name and tick count to handler', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      await vi.advanceTimersByTimeAsync(1000)
      expect(handler).toHaveBeenCalledWith('test', 1)

      await vi.advanceTimersByTimeAsync(1000)
      expect(handler).toHaveBeenCalledWith('test', 2)
    })

    it('should run immediately when runImmediately is true', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
        runImmediately: true,
      })

      // Handler should be called immediately with tick 1
      await vi.advanceTimersByTimeAsync(0)
      expect(handler).toHaveBeenCalledWith('test', 1)
    })

    it('should replace existing heartbeat with same name', async () => {
      const handler1 = vi.fn().mockResolvedValue(undefined)
      const handler2 = vi.fn().mockResolvedValue(undefined)

      service.register('test', {
        intervalMs: 1000,
        handler: handler1,
      })

      service.register('test', {
        intervalMs: 1000,
        handler: handler2,
      })

      await vi.advanceTimersByTimeAsync(1000)

      // Only handler2 should be called
      expect(handler1).not.toHaveBeenCalled()
      expect(handler2).toHaveBeenCalled()
    })

    it('should handle handler errors gracefully', async () => {
      const handler = vi.fn().mockRejectedValue(new Error('Test error'))
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      // Should not throw
      await vi.advanceTimersByTimeAsync(1000)

      // Heartbeat should still be active
      const status = service.getStatus('test')
      expect(status?.active).toBe(true)
    })
  })

  describe('unregister', () => {
    it('should unregister a heartbeat', () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      const result = service.unregister('test')
      expect(result).toBe(true)
      expect(service.listNames()).not.toContain('test')
    })

    it('should return false for non-existent heartbeat', () => {
      const result = service.unregister('nonexistent')
      expect(result).toBe(false)
    })

    it('should stop the interval timer', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      service.unregister('test')

      await vi.advanceTimersByTimeAsync(5000)
      expect(handler).not.toHaveBeenCalled()
    })
  })

  describe('trigger', () => {
    it('should manually trigger a heartbeat', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 10000, // Long interval
        handler,
      })

      await service.trigger('test')
      expect(handler).toHaveBeenCalledWith('test', 1)
    })

    it('should increment tick count on trigger', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 10000,
        handler,
      })

      await service.trigger('test')
      await service.trigger('test')

      expect(handler).toHaveBeenCalledWith('test', 2)
    })

    it('should throw for non-existent heartbeat', async () => {
      await expect(service.trigger('nonexistent')).rejects.toThrow(
        "Heartbeat 'nonexistent' not found"
      )
    })
  })

  describe('getStatus', () => {
    it('should return status for registered heartbeat', () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      const status = service.getStatus('test')
      expect(status).not.toBeNull()
      expect(status?.active).toBe(true)
      expect(status?.tick).toBe(0)
      expect(status?.intervalMs).toBe(1000)
    })

    it('should return null for non-existent heartbeat', () => {
      const status = service.getStatus('nonexistent')
      expect(status).toBeNull()
    })

    it('should track tick count', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.register('test', {
        intervalMs: 1000,
        handler,
      })

      await vi.advanceTimersByTimeAsync(3000)

      const status = service.getStatus('test')
      expect(status?.tick).toBe(3)
    })
  })

  describe('listNames', () => {
    it('should return empty array when no heartbeats', () => {
      expect(service.listNames()).toEqual([])
    })

    it('should return all registered heartbeat names', () => {
      const handler = vi.fn().mockResolvedValue(undefined)

      service.register('heartbeat1', { intervalMs: 1000, handler })
      service.register('heartbeat2', { intervalMs: 2000, handler })
      service.register('heartbeat3', { intervalMs: 3000, handler })

      const names = service.listNames()
      expect(names).toContain('heartbeat1')
      expect(names).toContain('heartbeat2')
      expect(names).toContain('heartbeat3')
    })
  })

  describe('stopAll', () => {
    it('should stop all heartbeats', () => {
      const handler = vi.fn().mockResolvedValue(undefined)

      service.register('heartbeat1', { intervalMs: 1000, handler })
      service.register('heartbeat2', { intervalMs: 2000, handler })

      service.stopAll()

      expect(service.listNames()).toEqual([])
    })

    it('should stop interval timers', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)

      service.register('heartbeat1', { intervalMs: 1000, handler })

      service.stopAll()

      await vi.advanceTimersByTimeAsync(5000)
      expect(handler).not.toHaveBeenCalled()
    })
  })
})
