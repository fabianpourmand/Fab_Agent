/**
 * PairingService Unit Tests
 *
 * Tests for user authentication via 6-digit pairing codes,
 * including code generation, validation, and rate limiting.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { PairingService, createPairingService } from './pairing.service.js'
import { MessageBus } from '../../core/message-bus.js'

// Mock MessageBus
const createMockMessageBus = (): MessageBus => {
  return {
    emit: vi.fn().mockResolvedValue(undefined),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
  } as unknown as MessageBus
}

describe('PairingService', () => {
  let service: PairingService
  let messageBus: MessageBus

  beforeEach(() => {
    messageBus = createMockMessageBus()
    service = createPairingService(messageBus)
  })

  afterEach(async () => {
    await service.clear()
    vi.clearAllMocks()
  })

  describe('generatePairingCode', () => {
    it('should generate a 6-digit code', async () => {
      const code = await service.generatePairingCode('user-1')
      expect(code).toMatch(/^\d{6}$/)
    })

    it('should generate different codes for different users', async () => {
      const code1 = await service.generatePairingCode('user-1')
      const code2 = await service.generatePairingCode('user-2')
      // Codes should be different (with very high probability)
      expect(code1).not.toBe(code2)
    })

    it('should replace existing code for same user', async () => {
      const code1 = await service.generatePairingCode('user-1')
      const code2 = await service.generatePairingCode('user-1')
      // Second code should be different
      expect(code1).not.toBe(code2)
      // Only the second code should be valid
      const valid1 = await service.validatePairingCode('user-1', code1)
      expect(valid1).toBe(false)
    })

    it('should emit CODE_GENERATED event', async () => {
      await service.generatePairingCode('user-1')
      expect(messageBus.emit).toHaveBeenCalledWith(
        'security.pairing.code_generated',
        expect.objectContaining({
          userId: 'user-1',
          codeLength: 6,
        })
      )
    })

    it('should respect custom expiration time', async () => {
      await service.generatePairingCode('user-1', 10)
      const expiration = await service.getCodeExpiration('user-1')
      expect(expiration).toBeGreaterThan(Date.now())
    })

    it('should validate userId', async () => {
      await expect(service.generatePairingCode('')).rejects.toThrow()
    })
  })

  describe('validatePairingCode', () => {
    it('should validate correct code', async () => {
      const code = await service.generatePairingCode('user-1')
      const isValid = await service.validatePairingCode('user-1', code)
      expect(isValid).toBe(true)
    })

    it('should reject incorrect code', async () => {
      await service.generatePairingCode('user-1')
      const isValid = await service.validatePairingCode('user-1', '000000')
      expect(isValid).toBe(false)
    })

    it('should reject code for non-existent user', async () => {
      const isValid = await service.validatePairingCode('unknown-user', '123456')
      expect(isValid).toBe(false)
    })

    it('should reject expired code', async () => {
      vi.useFakeTimers()
      const code = await service.generatePairingCode('user-1', 1) // 1 minute expiration

      // Advance time by 2 minutes
      vi.advanceTimersByTime(2 * 60 * 1000)

      const isValid = await service.validatePairingCode('user-1', code)
      expect(isValid).toBe(false)

      vi.useRealTimers()
    })

    it('should clear code after successful validation', async () => {
      const code = await service.generatePairingCode('user-1')
      await service.validatePairingCode('user-1', code)

      // Second validation should fail
      const secondValidation = await service.validatePairingCode('user-1', code)
      expect(secondValidation).toBe(false)
    })

    it('should auto-pair user on successful validation', async () => {
      const code = await service.generatePairingCode('user-1')
      await service.validatePairingCode('user-1', code)

      const isPaired = await service.isPaired('user-1')
      expect(isPaired).toBe(true)
    })

    it('should emit VALIDATION_FAILED event on failure', async () => {
      await service.generatePairingCode('user-1')
      await service.validatePairingCode('user-1', '000000')

      expect(messageBus.emit).toHaveBeenCalledWith(
        'security.pairing.validation_failed',
        expect.objectContaining({
          userId: 'user-1',
          reason: 'invalid_code',
        })
      )
    })

    it('should validate code format', async () => {
      await service.generatePairingCode('user-1')
      await expect(service.validatePairingCode('user-1', 'abc')).rejects.toThrow()
    })
  })

  describe('rate limiting', () => {
    it('should track failed attempts', async () => {
      await service.generatePairingCode('user-1')

      // Make several failed attempts
      for (let i = 0; i < 3; i++) {
        await service.validatePairingCode('user-1', '000000')
      }

      const remaining = await service.getRemainingAttempts('user-1')
      expect(remaining).toBeLessThan(5)
    })

    it('should throw error when rate limited', async () => {
      await service.generatePairingCode('user-1')

      // Exhaust attempts
      for (let i = 0; i < 5; i++) {
        await service.validatePairingCode('user-1', '000000').catch(() => {})
      }

      // Next attempt should throw
      await expect(
        service.validatePairingCode('user-1', '000000')
      ).rejects.toThrow('Too many pairing attempts')
    })

    it('should return max attempts for new user', async () => {
      const remaining = await service.getRemainingAttempts('new-user')
      expect(remaining).toBe(5)
    })
  })

  describe('user pairing state', () => {
    it('should start unpaired', async () => {
      const isPaired = await service.isPaired('user-1')
      expect(isPaired).toBe(false)
    })

    it('should pair user', async () => {
      await service.pairUser('user-1')
      const isPaired = await service.isPaired('user-1')
      expect(isPaired).toBe(true)
    })

    it('should unpair user', async () => {
      await service.pairUser('user-1')
      await service.unpairUser('user-1', 'manual unpair')

      const isPaired = await service.isPaired('user-1')
      expect(isPaired).toBe(false)
    })

    it('should emit USER_PAIRED event', async () => {
      await service.pairUser('user-1')
      expect(messageBus.emit).toHaveBeenCalledWith(
        'security.pairing.user_paired',
        expect.objectContaining({
          userId: 'user-1',
        })
      )
    })

    it('should emit USER_UNPAIRED event', async () => {
      await service.pairUser('user-1')
      await service.unpairUser('user-1', 'test reason')

      expect(messageBus.emit).toHaveBeenCalledWith(
        'security.pairing.user_unpaired',
        expect.objectContaining({
          userId: 'user-1',
          reason: 'test reason',
        })
      )
    })

    it('should handle unpair of non-existent user gracefully', async () => {
      await expect(service.unpairUser('unknown')).resolves.not.toThrow()
    })
  })

  describe('getPairedUsers', () => {
    it('should return empty array when no users paired', async () => {
      const users = await service.getPairedUsers()
      expect(users).toHaveLength(0)
    })

    it('should return paired users', async () => {
      await service.pairUser('user-1')
      await service.pairUser('user-2')

      const users = await service.getPairedUsers()
      expect(users).toContain('user-1')
      expect(users).toContain('user-2')
    })
  })

  describe('getCodeExpiration', () => {
    it('should return null for user without code', async () => {
      const expiration = await service.getCodeExpiration('user-1')
      expect(expiration).toBeNull()
    })

    it('should return expiration time', async () => {
      await service.generatePairingCode('user-1', 5)
      const expiration = await service.getCodeExpiration('user-1')
      expect(expiration).toBeGreaterThan(Date.now())
    })

    it('should return null for expired code', async () => {
      vi.useFakeTimers()
      await service.generatePairingCode('user-1', 1)

      vi.advanceTimersByTime(2 * 60 * 1000)

      const expiration = await service.getCodeExpiration('user-1')
      expect(expiration).toBeNull()

      vi.useRealTimers()
    })
  })

  describe('revokePairingCode', () => {
    it('should revoke existing code', async () => {
      await service.generatePairingCode('user-1')
      const revoked = await service.revokePairingCode('user-1')
      expect(revoked).toBe(true)
    })

    it('should return false when no code exists', async () => {
      const revoked = await service.revokePairingCode('user-1')
      expect(revoked).toBe(false)
    })

    it('should make code invalid after revocation', async () => {
      const code = await service.generatePairingCode('user-1')
      await service.revokePairingCode('user-1')

      const isValid = await service.validatePairingCode('user-1', code)
      expect(isValid).toBe(false)
    })
  })

  describe('getStats', () => {
    it('should return statistics', async () => {
      await service.pairUser('user-1')
      await service.generatePairingCode('user-2')

      const stats = service.getStats()
      expect(stats.totalUsers).toBeGreaterThanOrEqual(2)
      expect(stats.pairedUsers).toBeGreaterThanOrEqual(1)
      expect(stats.pendingCodes).toBeGreaterThanOrEqual(1)
    })
  })

  describe('clear', () => {
    it('should clear all data', async () => {
      await service.pairUser('user-1')
      await service.generatePairingCode('user-2')

      await service.clear()

      const stats = service.getStats()
      expect(stats.totalUsers).toBe(0)
    })
  })
})
