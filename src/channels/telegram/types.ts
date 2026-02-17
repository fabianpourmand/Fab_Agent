/**
 * Telegram Channel Types
 *
 * Defines all types, interfaces, and Zod schemas specific to the Telegram channel.
 * Includes session management, pairing state, and channel options.
 *
 * @module channels/telegram/types
 */

import { z } from 'zod'

// =============================================================================
// Telegram Channel Options
// =============================================================================

/**
 * Zod schema for Telegram channel configuration options
 */
export const TelegramChannelOptionsSchema = z.object({
  /** Telegram bot token from BotFather */
  botToken: z.string().min(1, 'Bot token is required'),
  /** Optional webhook URL (if not set, uses long polling) */
  webhookUrl: z.string().url().optional(),
  /** List of allowed Telegram chat IDs (if set, all other chats are rejected) */
  allowedChatIds: z.array(z.number().int()).optional(),
  /** Admin chat ID for status notifications */
  adminChatId: z.number().int().optional(),
  /** Maximum message length before splitting (default: 4096) */
  maxMessageLength: z.number().int().positive().default(4096),
})

export type TelegramChannelOptions = z.infer<typeof TelegramChannelOptionsSchema>

// =============================================================================
// Telegram Session
// =============================================================================

/**
 * Represents an active Telegram chat session
 */
export interface TelegramSession {
  /** Telegram chat ID */
  chatId: number
  /** Telegram user ID */
  userId: number
  /** Telegram username (without @) */
  username?: string
  /** Whether this chat has admin privileges */
  isAdmin: boolean
  /** Whether this chat has completed pairing */
  isPaired: boolean
  /** Timestamp of last activity */
  lastActivity: Date
}

// =============================================================================
// Pairing State
// =============================================================================

/**
 * Represents an in-progress pairing attempt for a Telegram chat
 */
export interface PairingState {
  /** Telegram chat ID attempting to pair */
  chatId: number
  /** The pairing code being validated */
  code: string
  /** When the pairing attempt expires */
  expiresAt: Date
  /** Number of failed validation attempts */
  attempts: number
}

// =============================================================================
// Rate Limit State
// =============================================================================

/**
 * Rate limit tracking for a single chat
 */
export interface RateLimitEntry {
  /** Timestamps of recent messages (sliding window) */
  timestamps: number[]
}
