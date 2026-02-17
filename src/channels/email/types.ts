/**
 * Email Channel Types
 *
 * Defines all types, interfaces, and Zod schemas specific to the Email channel.
 * Includes session management, IMAP/SMTP configuration, and rate limit tracking.
 *
 * @module channels/email/types
 */

import { z } from 'zod'

// =============================================================================
// Email Channel Options
// =============================================================================

/**
 * Zod schema for Email channel configuration options
 */
export const EmailChannelOptionsSchema = z.object({
  // ---------------------------------------------------------------------------
  // IMAP settings (incoming)
  // ---------------------------------------------------------------------------
  /** IMAP server hostname */
  imapHost: z.string().min(1, 'IMAP host is required'),
  /** IMAP server port (default: 993 for TLS) */
  imapPort: z.number().int().positive().default(993),
  /** IMAP account username */
  imapUser: z.string().min(1, 'IMAP user is required'),
  /** IMAP account password */
  imapPassword: z.string().min(1, 'IMAP password is required'),
  /** Whether to use TLS for IMAP connection */
  imapTls: z.boolean().default(true),
  /** Mailbox folder to monitor (default: INBOX) */
  imapMailbox: z.string().default('INBOX'),
  /** How often to poll for new emails in milliseconds (default: 30s) */
  pollIntervalMs: z.number().int().positive().default(30000),

  // ---------------------------------------------------------------------------
  // SMTP settings (outgoing)
  // ---------------------------------------------------------------------------
  /** SMTP server hostname */
  smtpHost: z.string().min(1, 'SMTP host is required'),
  /** SMTP server port (default: 587 for STARTTLS) */
  smtpPort: z.number().int().positive().default(587),
  /** SMTP account username */
  smtpUser: z.string().min(1, 'SMTP user is required'),
  /** SMTP account password */
  smtpPassword: z.string().min(1, 'SMTP password is required'),
  /** Whether to use implicit TLS (true for port 465, false for STARTTLS) */
  smtpSecure: z.boolean().default(false),
  /** From email address */
  fromAddress: z.string().email('fromAddress must be a valid email address'),
  /** From display name */
  fromName: z.string().optional(),

  // ---------------------------------------------------------------------------
  // Security
  // ---------------------------------------------------------------------------
  /** Optional whitelist of allowed sender email addresses */
  allowedSenders: z.array(z.string()).optional(),
  /** Subject prefix added to outgoing reply subjects */
  subjectPrefix: z.string().default('[Agent]'),
  /** Maximum accepted email size in bytes (default: 1MB) */
  maxEmailSize: z.number().int().positive().default(1048576),
})

export type EmailChannelOptions = z.infer<typeof EmailChannelOptionsSchema>

// =============================================================================
// Email Session
// =============================================================================

/**
 * Represents an active email session tracked by sender address
 */
export interface EmailSession {
  /** Sender's email address */
  emailAddress: string
  /** Timestamp of last received message */
  lastSeen: Date
  /** Total number of messages received from this sender */
  messageCount: number
  /** Last processed IMAP UID to avoid duplicate processing */
  lastUid?: number
}

// =============================================================================
// Rate Limit State
// =============================================================================

/**
 * Rate limit tracking for a single email sender
 */
export interface RateLimitEntry {
  /** Timestamps of recent messages (sliding window) */
  timestamps: number[]
}
