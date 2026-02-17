/**
 * WebhookHandler Unit Tests
 *
 * Tests for webhook registration and invocation.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { WebhookHandler } from './webhook.handler.js'

describe('WebhookHandler', () => {
  let handler: WebhookHandler

  beforeEach(() => {
    handler = new WebhookHandler()
  })

  describe('register', () => {
    it('should register a webhook', () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler)

      expect(handler.has('my-webhook')).toBe(true)
    })

    it('should register with secret', () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler, 'my-secret')

      expect(handler.has('my-webhook')).toBe(true)
    })

    it('should overwrite existing webhook', () => {
      const handler1 = vi.fn().mockResolvedValue(undefined)
      const handler2 = vi.fn().mockResolvedValue(undefined)

      handler.register('my-webhook', handler1)
      handler.register('my-webhook', handler2)

      expect(handler.listNames()).toHaveLength(1)
    })
  })

  describe('unregister', () => {
    it('should unregister a webhook', () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler)

      const result = handler.unregister('my-webhook')
      expect(result).toBe(true)
      expect(handler.has('my-webhook')).toBe(false)
    })

    it('should return false for non-existent webhook', () => {
      const result = handler.unregister('nonexistent')
      expect(result).toBe(false)
    })
  })

  describe('handle', () => {
    it('should invoke handler with payload', async () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler)

      const payload = { data: 'test' }
      await handler.handle('my-webhook', payload)

      expect(jobHandler).toHaveBeenCalledWith('my-webhook', payload)
    })

    it('should throw for non-existent webhook', async () => {
      await expect(handler.handle('nonexistent', {})).rejects.toThrow(
        "Webhook 'nonexistent' not registered"
      )
    })

    it('should validate secret when required', async () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler, 'secret123')

      await expect(
        handler.handle('my-webhook', {}, 'wrong-secret')
      ).rejects.toThrow("Invalid webhook secret")

      expect(jobHandler).not.toHaveBeenCalled()
    })

    it('should pass with correct secret', async () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler, 'secret123')

      await handler.handle('my-webhook', {}, 'secret123')
      expect(jobHandler).toHaveBeenCalled()
    })

    it('should work without secret when none required', async () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler)

      await handler.handle('my-webhook', {})
      expect(jobHandler).toHaveBeenCalled()
    })

    it('should increment invoke count', async () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler)

      await handler.handle('my-webhook', {})
      await handler.handle('my-webhook', {})

      const info = handler.getInfo('my-webhook')
      expect(info?.invokeCount).toBe(2)
    })

    it('should update lastInvokedAt', async () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler)

      const before = new Date()
      await handler.handle('my-webhook', {})
      const after = new Date()

      const info = handler.getInfo('my-webhook')
      expect(info?.lastInvokedAt).toBeDefined()
      expect(info?.lastInvokedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime())
      expect(info?.lastInvokedAt!.getTime()).toBeLessThanOrEqual(after.getTime())
    })

    it('should propagate handler errors', async () => {
      const jobHandler = vi.fn().mockRejectedValue(new Error('Handler failed'))
      handler.register('my-webhook', jobHandler)

      await expect(handler.handle('my-webhook', {})).rejects.toThrow('Handler failed')
    })
  })

  describe('has', () => {
    it('should return true for registered webhook', () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler)

      expect(handler.has('my-webhook')).toBe(true)
    })

    it('should return false for non-existent webhook', () => {
      expect(handler.has('nonexistent')).toBe(false)
    })
  })

  describe('listNames', () => {
    it('should return empty array when no webhooks', () => {
      expect(handler.listNames()).toEqual([])
    })

    it('should return all registered webhook names', () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)

      handler.register('webhook1', jobHandler)
      handler.register('webhook2', jobHandler)
      handler.register('webhook3', jobHandler)

      const names = handler.listNames()
      expect(names).toContain('webhook1')
      expect(names).toContain('webhook2')
      expect(names).toContain('webhook3')
    })
  })

  describe('getInfo', () => {
    it('should return null for non-existent webhook', () => {
      expect(handler.getInfo('nonexistent')).toBeNull()
    })

    it('should return webhook info without sensitive data', () => {
      const jobHandler = vi.fn().mockResolvedValue(undefined)
      handler.register('my-webhook', jobHandler, 'secret')

      const info = handler.getInfo('my-webhook')
      expect(info).not.toBeNull()
      expect(info?.name).toBe('my-webhook')
      expect(info?.registeredAt).toBeInstanceOf(Date)
      expect(info?.invokeCount).toBe(0)
      // Should not expose handler or secret
      expect((info as Record<string, unknown>).handler).toBeUndefined()
      expect((info as Record<string, unknown>).secret).toBeUndefined()
    })
  })
})
