/**
 * Pairing Service
 *
 * Handles user authentication via 6-digit pairing codes.
 * Provides secure code generation, validation, and user state management.
 */

import 'reflect-metadata'
import { singleton, inject } from 'tsyringe'
import { z } from 'zod'
import { randomBytes, bytesToHex } from '@noble/hashes/utils.js'
import { sha256 } from '@noble/hashes/sha2.js'

import { MessageBus } from '../../core/message-bus.js'
import { SecurityError, ErrorCode } from '../../core/errors/index.js'
import { type UserId, UserId as createUserId } from '../../core/types/index.js'
import { createSecurityLogger, type Logger } from '../../observability/logger.js'

// ============================================================================
// Constants
// ============================================================================

const DEFAULT_EXPIRATION_MINUTES = 5
const MAX_ATTEMPTS = 5
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000 // 15 minutes
const CODE_LENGTH = 6

// ============================================================================
// Zod Schemas
// ============================================================================

const UserIdSchema = z.string().min(1).max(255)

const PairingCodeSchema = z
  .string()
  .length(CODE_LENGTH)
  .regex(/^\d{6}$/, 'Pairing code must be exactly 6 digits')

const ExpirationMinutesSchema = z
  .number()
  .int()
  .positive()
  .max(60)
  .default(DEFAULT_EXPIRATION_MINUTES)

// ============================================================================
// Types
// ============================================================================

interface PairingCodeEntry {
  code: string
  codeHash: string
  expiresAt: number
  createdAt: number
}

interface UserEntry {
  userId: UserId
  pairedAt: number
  pairingCode: PairingCodeEntry | null
  attempts: AttemptEntry[]
}

interface AttemptEntry {
  timestamp: number
  success: boolean
}

// ============================================================================
// Event Payloads
// ============================================================================

export const UserPairedEventSchema = z.object({
  userId: z.string(),
  pairedAt: z.number(),
  channel: z.string().optional(),
})

export const UserUnpairedEventSchema = z.object({
  userId: z.string(),
  unpairedAt: z.number(),
  reason: z.string().optional(),
})

export const PairingCodeGeneratedEventSchema = z.object({
  userId: z.string(),
  expiresAt: z.number(),
  codeLength: z.number(),
})

export const PairingValidationFailedEventSchema = z.object({
  userId: z.string(),
  reason: z.enum(['invalid_code', 'expired', 'rate_limited', 'not_found']),
  attemptCount: z.number(),
})

export type UserPairedEvent = z.infer<typeof UserPairedEventSchema>
export type UserUnpairedEvent = z.infer<typeof UserUnpairedEventSchema>
export type PairingCodeGeneratedEvent = z.infer<typeof PairingCodeGeneratedEventSchema>
export type PairingValidationFailedEvent = z.infer<typeof PairingValidationFailedEventSchema>

// Event type constants
export const PairingEventTypes = {
  USER_PAIRED: 'security.pairing.user_paired',
  USER_UNPAIRED: 'security.pairing.user_unpaired',
  CODE_GENERATED: 'security.pairing.code_generated',
  VALIDATION_FAILED: 'security.pairing.validation_failed',
} as const

// ============================================================================
// Pairing Service Implementation
// ============================================================================

@singleton()
export class PairingService {
  private readonly users: Map<string, UserEntry> = new Map()
  private readonly logger: Logger

  constructor(
    @inject(MessageBus) private readonly messageBus: MessageBus
  ) {
    this.logger = createSecurityLogger()
    this.logger.info({ component: 'PairingService' }, 'PairingService initialized')
  }

  // --------------------------------------------------------------------------
  // Code Generation
  // --------------------------------------------------------------------------

  /**
   * Generates a cryptographically secure 6-digit pairing code for a user.
   * Only one active code per user is allowed; generating a new code
   * invalidates any existing code.
   *
   * @param userId - The unique identifier for the user
   * @param expiresInMinutes - Optional expiration time in minutes (default: 5)
   * @returns The generated 6-digit code
   */
  async generatePairingCode(
    userId: string,
    expiresInMinutes?: number
  ): Promise<string> {
    // Validate inputs
    const validatedUserId = UserIdSchema.parse(userId)
    const validatedExpiration = ExpirationMinutesSchema.parse(
      expiresInMinutes ?? DEFAULT_EXPIRATION_MINUTES
    )

    // Generate cryptographically secure 6-digit code
    const code = this.generateSecureCode()

    // Hash the code for storage (don't store plaintext)
    const codeHash = this.hashCode(code)

    const now = Date.now()
    const expiresAt = now + validatedExpiration * 60 * 1000

    const codeEntry: PairingCodeEntry = {
      code, // Temporarily store for return; will be cleared on next operation
      codeHash,
      expiresAt,
      createdAt: now,
    }

    // Get or create user entry
    const userEntry = this.getOrCreateUserEntry(validatedUserId)

    // Replace any existing code (one active code per user)
    userEntry.pairingCode = codeEntry

    this.users.set(validatedUserId, userEntry)

    this.logger.info(
      {
        userId: validatedUserId,
        expiresAt,
        expiresInMinutes: validatedExpiration,
      },
      'Pairing code generated'
    )

    // Emit event
    await this.messageBus.emit(PairingEventTypes.CODE_GENERATED, {
      userId: validatedUserId,
      expiresAt,
      codeLength: CODE_LENGTH,
    })

    return code
  }

  /**
   * Generates a cryptographically secure 6-digit numeric code
   */
  private generateSecureCode(): string {
    // Generate 4 random bytes (32 bits of entropy)
    const bytes = randomBytes(4)

    // Convert to number and take modulo to get 6-digit range
    const value =
      (bytes[0] << 24) |
      (bytes[1] << 16) |
      (bytes[2] << 8) |
      bytes[3]

    // Ensure positive number and get 6 digits
    const positiveValue = value >>> 0 // Convert to unsigned
    const code = positiveValue % 1000000

    // Pad with leading zeros to ensure 6 digits
    return code.toString().padStart(CODE_LENGTH, '0')
  }

  /**
   * Hashes a code using SHA-256 for secure storage
   */
  private hashCode(code: string): string {
    const encoder = new TextEncoder()
    const hash = sha256(encoder.encode(code))
    return bytesToHex(hash)
  }

  // --------------------------------------------------------------------------
  // Code Validation
  // --------------------------------------------------------------------------

  /**
   * Validates a pairing code for a user.
   * Implements rate limiting (max 5 attempts per 15 minutes).
   * Deletes the code after successful validation.
   *
   * @param userId - The unique identifier for the user
   * @param code - The 6-digit code to validate
   * @returns true if valid, false otherwise
   */
  async validatePairingCode(userId: string, code: string): Promise<boolean> {
    // Validate inputs
    const validatedUserId = UserIdSchema.parse(userId)
    const validatedCode = PairingCodeSchema.parse(code)

    const userEntry = this.users.get(validatedUserId)

    // Check if user has a pending code
    if (!userEntry?.pairingCode) {
      this.logger.warn({ userId: validatedUserId }, 'No pending pairing code found')

      await this.emitValidationFailed(validatedUserId, 'not_found', 0)
      return false
    }

    // Check rate limiting
    if (this.isRateLimited(userEntry)) {
      this.logger.warn(
        { userId: validatedUserId, attempts: this.getRecentAttemptCount(userEntry) },
        'Rate limited: too many pairing attempts'
      )

      await this.emitValidationFailed(
        validatedUserId,
        'rate_limited',
        this.getRecentAttemptCount(userEntry)
      )

      throw new SecurityError('Too many pairing attempts. Please try again later.', {
        code: ErrorCode.SECURITY_PAIRING_FAILED,
        userId: validatedUserId,
        details: {
          reason: 'rate_limited',
          retryAfter: this.getRetryAfterSeconds(userEntry),
        },
      })
    }

    // Check expiration
    const now = Date.now()
    if (now > userEntry.pairingCode.expiresAt) {
      this.logger.warn({ userId: validatedUserId }, 'Pairing code expired')

      this.recordAttempt(userEntry, false)
      await this.emitValidationFailed(
        validatedUserId,
        'expired',
        this.getRecentAttemptCount(userEntry)
      )

      // Clear expired code
      userEntry.pairingCode = null
      return false
    }

    // Validate code by comparing hashes
    const providedHash = this.hashCode(validatedCode)
    const isValid = providedHash === userEntry.pairingCode.codeHash

    // Record attempt
    this.recordAttempt(userEntry, isValid)

    if (isValid) {
      this.logger.info({ userId: validatedUserId }, 'Pairing code validated successfully')

      // Clear the code after successful validation
      userEntry.pairingCode = null

      // Auto-pair the user on successful validation
      await this.pairUser(validatedUserId)

      return true
    }

    this.logger.warn(
      { userId: validatedUserId, attempts: this.getRecentAttemptCount(userEntry) },
      'Invalid pairing code'
    )

    await this.emitValidationFailed(
      validatedUserId,
      'invalid_code',
      this.getRecentAttemptCount(userEntry)
    )

    return false
  }

  /**
   * Checks if a user is rate limited
   */
  private isRateLimited(userEntry: UserEntry): boolean {
    return this.getRecentAttemptCount(userEntry) >= MAX_ATTEMPTS
  }

  /**
   * Gets the count of recent failed attempts within the rate limit window
   */
  private getRecentAttemptCount(userEntry: UserEntry): number {
    const windowStart = Date.now() - RATE_LIMIT_WINDOW_MS
    return userEntry.attempts.filter(
      (a) => a.timestamp >= windowStart && !a.success
    ).length
  }

  /**
   * Gets the number of seconds until rate limit resets
   */
  private getRetryAfterSeconds(userEntry: UserEntry): number {
    const windowStart = Date.now() - RATE_LIMIT_WINDOW_MS
    const oldestAttempt = userEntry.attempts
      .filter((a) => a.timestamp >= windowStart && !a.success)
      .sort((a, b) => a.timestamp - b.timestamp)[0]

    if (!oldestAttempt) return 0

    const resetTime = oldestAttempt.timestamp + RATE_LIMIT_WINDOW_MS
    return Math.ceil((resetTime - Date.now()) / 1000)
  }

  /**
   * Records a validation attempt
   */
  private recordAttempt(userEntry: UserEntry, success: boolean): void {
    userEntry.attempts.push({
      timestamp: Date.now(),
      success,
    })

    // Clean up old attempts (keep only last hour)
    const oneHourAgo = Date.now() - 60 * 60 * 1000
    userEntry.attempts = userEntry.attempts.filter((a) => a.timestamp >= oneHourAgo)
  }

  /**
   * Emits a validation failed event
   */
  private async emitValidationFailed(
    userId: string,
    reason: 'invalid_code' | 'expired' | 'rate_limited' | 'not_found',
    attemptCount: number
  ): Promise<void> {
    await this.messageBus.emit(PairingEventTypes.VALIDATION_FAILED, {
      userId,
      reason,
      attemptCount,
    })
  }

  // --------------------------------------------------------------------------
  // User State Management
  // --------------------------------------------------------------------------

  /**
   * Checks if a user is currently paired
   */
  async isPaired(userId: string): Promise<boolean> {
    const validatedUserId = UserIdSchema.parse(userId)
    const userEntry = this.users.get(validatedUserId)
    return userEntry?.pairedAt !== undefined && userEntry.pairedAt > 0
  }

  /**
   * Pairs a user with the system
   */
  async pairUser(userId: string): Promise<void> {
    const validatedUserId = UserIdSchema.parse(userId)
    const userEntry = this.getOrCreateUserEntry(validatedUserId)

    const now = Date.now()
    userEntry.pairedAt = now

    this.users.set(validatedUserId, userEntry)

    this.logger.info({ userId: validatedUserId, pairedAt: now }, 'User paired')

    await this.messageBus.emit(PairingEventTypes.USER_PAIRED, {
      userId: validatedUserId,
      pairedAt: now,
    })
  }

  /**
   * Unpairs a user from the system
   */
  async unpairUser(userId: string, reason?: string): Promise<void> {
    const validatedUserId = UserIdSchema.parse(userId)
    const userEntry = this.users.get(validatedUserId)

    if (!userEntry) {
      this.logger.warn({ userId: validatedUserId }, 'Attempted to unpair non-existent user')
      return
    }

    const now = Date.now()

    // Clear pairing state but keep the entry for rate limiting history
    userEntry.pairedAt = 0
    userEntry.pairingCode = null

    this.logger.info({ userId: validatedUserId, reason }, 'User unpaired')

    await this.messageBus.emit(PairingEventTypes.USER_UNPAIRED, {
      userId: validatedUserId,
      unpairedAt: now,
      reason,
    })
  }

  /**
   * Gets all currently paired user IDs
   */
  async getPairedUsers(): Promise<string[]> {
    const pairedUsers: string[] = []

    for (const [userId, entry] of this.users) {
      if (entry.pairedAt > 0) {
        pairedUsers.push(userId)
      }
    }

    return pairedUsers
  }

  // --------------------------------------------------------------------------
  // Utility Methods
  // --------------------------------------------------------------------------

  /**
   * Gets or creates a user entry
   */
  private getOrCreateUserEntry(userId: string): UserEntry {
    const existing = this.users.get(userId)
    if (existing) {
      return existing
    }

    const newEntry: UserEntry = {
      userId: createUserId(userId),
      pairedAt: 0,
      pairingCode: null,
      attempts: [],
    }

    this.users.set(userId, newEntry)
    return newEntry
  }

  /**
   * Gets the expiration time for a user's current pairing code
   * Returns null if no code exists or code is expired
   */
  async getCodeExpiration(userId: string): Promise<number | null> {
    const validatedUserId = UserIdSchema.parse(userId)
    const userEntry = this.users.get(validatedUserId)

    if (!userEntry?.pairingCode) {
      return null
    }

    const now = Date.now()
    if (now > userEntry.pairingCode.expiresAt) {
      // Code is expired, clean it up
      userEntry.pairingCode = null
      return null
    }

    return userEntry.pairingCode.expiresAt
  }

  /**
   * Revokes any pending pairing code for a user
   */
  async revokePairingCode(userId: string): Promise<boolean> {
    const validatedUserId = UserIdSchema.parse(userId)
    const userEntry = this.users.get(validatedUserId)

    if (!userEntry?.pairingCode) {
      return false
    }

    userEntry.pairingCode = null
    this.logger.info({ userId: validatedUserId }, 'Pairing code revoked')

    return true
  }

  /**
   * Gets the number of remaining validation attempts for a user
   */
  async getRemainingAttempts(userId: string): Promise<number> {
    const validatedUserId = UserIdSchema.parse(userId)
    const userEntry = this.users.get(validatedUserId)

    if (!userEntry) {
      return MAX_ATTEMPTS
    }

    const recentAttempts = this.getRecentAttemptCount(userEntry)
    return Math.max(0, MAX_ATTEMPTS - recentAttempts)
  }

  /**
   * Clears all data (useful for testing)
   */
  async clear(): Promise<void> {
    this.users.clear()
    this.logger.info('Pairing service data cleared')
  }

  /**
   * Gets statistics about the pairing service
   */
  getStats(): {
    totalUsers: number
    pairedUsers: number
    pendingCodes: number
  } {
    let pairedUsers = 0
    let pendingCodes = 0

    for (const entry of this.users.values()) {
      if (entry.pairedAt > 0) pairedUsers++
      if (entry.pairingCode && entry.pairingCode.expiresAt > Date.now()) {
        pendingCodes++
      }
    }

    return {
      totalUsers: this.users.size,
      pairedUsers,
      pendingCodes,
    }
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Creates a new PairingService instance.
 * Prefer using dependency injection via tsyringe.
 */
export function createPairingService(messageBus: MessageBus): PairingService {
  return new PairingService(messageBus)
}
