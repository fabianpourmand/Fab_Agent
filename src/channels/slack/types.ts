/**
 * Slack Channel Types
 *
 * Defines all types, interfaces, and Zod schemas specific to the Slack channel.
 * Includes session management and channel options.
 *
 * @module channels/slack/types
 */

import { z } from 'zod'

// =============================================================================
// Slack Channel Options
// =============================================================================

/**
 * Zod schema for Slack channel configuration options
 */
export const SlackChannelOptionsSchema = z.object({
  /** Slack signing secret for request verification */
  signingSecret: z.string().min(1, 'Signing secret is required'),
  /** Slack bot token (xoxb-...) */
  botToken: z.string().min(1, 'Bot token is required'),
  /** Slack app-level token for Socket Mode (xapp-...) */
  appToken: z.string().optional(),
  /** HTTP port when not using Socket Mode (default: 3001) */
  port: z.number().int().positive().default(3001),
  /** Use Socket Mode instead of HTTP server (default: true) */
  socketMode: z.boolean().default(true),
  /** List of allowed Slack user IDs (if set, all other users are rejected) */
  allowedUserIds: z.array(z.string()).optional(),
  /** Admin user ID for status notifications */
  adminUserId: z.string().optional(),
  /** Maximum message length before splitting (default: 3000) */
  maxMessageLength: z.number().int().positive().default(3000),
  /** Rate limit: max messages per user per minute (default: 20) */
  rateLimitPerMinute: z.number().int().positive().default(20),
})

export type SlackChannelOptions = z.infer<typeof SlackChannelOptionsSchema>

// =============================================================================
// Slack Session
// =============================================================================

/**
 * Represents an active Slack user session
 */
export interface SlackSession {
  /** Slack user ID */
  userId: string
  /** Slack username / display name */
  userName: string
  /** Slack channel or DM ID used for this session */
  channelId: string
  /** Slack workspace (team) ID */
  teamId: string
  /** Timestamp of last activity */
  lastSeen: Date
  /** Total number of messages sent in this session */
  messageCount: number
}

// =============================================================================
// Rate Limit State
// =============================================================================

/**
 * Rate limit tracking for a single Slack user
 */
export interface RateLimitEntry {
  /** Timestamps of recent messages (sliding window) */
  timestamps: number[]
}
