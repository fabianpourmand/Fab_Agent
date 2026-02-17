/**
 * Email Channel Implementation
 *
 * Implements the IChannel interface for email communication.
 * Uses IMAP polling for incoming messages and SMTP (nodemailer) for outgoing replies.
 * Features sender whitelisting, rate limiting, and duplicate-prevention via UID tracking.
 *
 * @module channels/email/email.channel
 */

import 'reflect-metadata'
import { injectable } from 'tsyringe'
import Imap from 'imap'
import { simpleParser } from 'mailparser'
import nodemailer from 'nodemailer'
import { randomUUID } from 'crypto'
import { z } from 'zod'

import {
  type IChannel,
  type ChannelConfig,
  type InboundMessage,
  type OutboundMessage,
  type MessageHandler,
  ChannelType,
} from '../../core/interfaces/index.js'
import { createChannelLogger, type Logger } from '../../observability/logger.js'
import {
  type EmailChannelOptions,
  type EmailSession,
  type RateLimitEntry,
  EmailChannelOptionsSchema,
} from './types.js'

// =============================================================================
// Constants
// =============================================================================

const CHANNEL_NAME = 'email'
const MAX_MESSAGES_PER_MINUTE = 10
const RATE_LIMIT_WINDOW_MS = 60 * 1000 // 1 minute

// =============================================================================
// EmailChannel Implementation
// =============================================================================

/**
 * Email channel that implements IChannel for IMAP/SMTP email communication.
 *
 * Message flow:
 * 1. IMAP polling fetches unseen messages from the configured mailbox
 * 2. Each message is parsed, validated, and converted to InboundMessage
 * 3. Registered handlers are called with the InboundMessage
 * 4. Outbound replies are sent via SMTP using nodemailer
 */
@injectable()
export class EmailChannel implements IChannel {
  readonly name = CHANNEL_NAME
  readonly type = ChannelType.EMAIL

  private _isActive = false
  private options: EmailChannelOptions | null = null
  private readonly messageHandlers: Set<MessageHandler> = new Set()
  private readonly sessions: Map<string, EmailSession> = new Map()
  private readonly rateLimits: Map<string, RateLimitEntry> = new Map()
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private lastProcessedUid = 0
  private readonly logger: Logger

  constructor() {
    this.logger = createChannelLogger(CHANNEL_NAME)
  }

  // ===========================================================================
  // IChannel: isActive
  // ===========================================================================

  get isActive(): boolean {
    return this._isActive
  }

  // ===========================================================================
  // IChannel: initialize
  // ===========================================================================

  async initialize(config: ChannelConfig): Promise<void> {
    this.logger.info(
      { config: { type: config.type, enabled: config.enabled } },
      'Initializing Email channel'
    )

    if (!config.credentials) {
      throw new Error('Email channel requires credentials in config.credentials')
    }

    const rawOptions: Record<string, unknown> = {
      ...config.options,
      imapHost: config.credentials.imapHost,
      imapUser: config.credentials.imapUser,
      imapPassword: config.credentials.imapPassword,
      smtpHost: config.credentials.smtpHost,
      smtpUser: config.credentials.smtpUser,
      smtpPassword: config.credentials.smtpPassword,
      fromAddress: config.credentials.fromAddress,
    }

    try {
      this.options = EmailChannelOptionsSchema.parse(rawOptions)
    } catch (error) {
      if (error instanceof z.ZodError) {
        throw new Error(`Invalid Email channel options: ${error.message}`)
      }
      throw error
    }

    this.logger.info('Email channel initialized successfully')
  }

  // ===========================================================================
  // IChannel: start
  // ===========================================================================

  async start(): Promise<void> {
    if (!this.options) {
      throw new Error('Email channel must be initialized before starting')
    }

    this.logger.info(
      { pollIntervalMs: this.options.pollIntervalMs },
      'Starting Email channel (IMAP polling mode)'
    )

    // Perform initial poll immediately, then schedule recurring polls
    await this.pollForNewEmails()

    this.pollTimer = setInterval(() => {
      this.pollForNewEmails().catch((error: unknown) => {
        this.logger.error({ err: error }, 'Error during scheduled email poll')
      })
    }, this.options.pollIntervalMs)

    this._isActive = true
    this.logger.info('Email channel started successfully')
  }

  // ===========================================================================
  // IChannel: stop
  // ===========================================================================

  async stop(): Promise<void> {
    this.logger.info('Stopping Email channel')

    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }

    this._isActive = false
    this.logger.info('Email channel stopped successfully')
  }

  // ===========================================================================
  // IChannel: send
  // ===========================================================================

  async send(message: OutboundMessage): Promise<void> {
    if (!this.options) {
      throw new Error('Email channel is not initialized')
    }

    if (!message.userId) {
      throw new Error('OutboundMessage.userId (recipient email address) is required for Email channel')
    }

    const recipientEmail = message.userId
    const subjectLine = this.buildReplySubject(message)

    this.logger.info(
      { to: recipientEmail, channelId: message.channelId },
      'Sending email reply'
    )

    try {
      const transporter = nodemailer.createTransport({
        host: this.options.smtpHost,
        port: this.options.smtpPort,
        secure: this.options.smtpSecure,
        auth: {
          user: this.options.smtpUser,
          pass: this.options.smtpPassword,
        },
      })

      const fromField = this.options.fromName
        ? `"${this.options.fromName}" <${this.options.fromAddress}>`
        : this.options.fromAddress

      await transporter.sendMail({
        from: fromField,
        to: recipientEmail,
        subject: subjectLine,
        text: message.content,
        ...(message.replyTo ? { inReplyTo: message.replyTo, references: message.replyTo } : {}),
      })

      this.logger.info({ to: recipientEmail }, 'Email reply sent successfully')
    } catch (error) {
      this.logger.error({ err: error, to: recipientEmail }, 'Failed to send email reply')
      throw new Error(`Failed to send email: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // ===========================================================================
  // IChannel: onMessage / offMessage
  // ===========================================================================

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.add(handler)
    this.logger.debug({ handlerCount: this.messageHandlers.size }, 'Message handler registered')
  }

  offMessage(handler: MessageHandler): void {
    this.messageHandlers.delete(handler)
    this.logger.debug({ handlerCount: this.messageHandlers.size }, 'Message handler removed')
  }

  // ===========================================================================
  // Private: IMAP Polling
  // ===========================================================================

  private async pollForNewEmails(): Promise<void> {
    if (!this.options) return

    this.logger.debug('Polling for new emails via IMAP')

    return new Promise<void>((resolve) => {
      if (!this.options) {
        resolve()
        return
      }

      const imap = new Imap({
        user: this.options.imapUser,
        password: this.options.imapPassword,
        host: this.options.imapHost,
        port: this.options.imapPort,
        tls: this.options.imapTls,
        tlsOptions: { rejectUnauthorized: false },
      })

      const cleanup = (err?: Error) => {
        try {
          imap.end()
        } catch {
          // Ignore cleanup errors
        }
        if (err) {
          this.logger.error({ err }, 'IMAP poll error')
        }
        resolve()
      }

      imap.once('error', (err: Error) => {
        cleanup(err)
      })

      imap.once('ready', () => {
        if (!this.options) {
          cleanup()
          return
        }

        imap.openBox(this.options.imapMailbox, false, (openErr) => {
          if (openErr) {
            cleanup(openErr)
            return
          }

          // Search for UNSEEN messages only
          const searchCriteria: Array<string | string[]> = ['UNSEEN']

          // If we have a last processed UID, only fetch newer messages
          if (this.lastProcessedUid > 0) {
            searchCriteria.push(['UID', `${this.lastProcessedUid + 1}:*`])
          }

          imap.search(searchCriteria, (searchErr, results) => {
            if (searchErr) {
              cleanup(searchErr)
              return
            }

            if (!results || results.length === 0) {
              this.logger.debug('No new emails found during poll')
              cleanup()
              return
            }

            this.logger.debug({ count: results.length }, 'Found new emails to process')

            const pendingMessages: Array<Promise<void>> = []

            const fetch = imap.fetch(results, { bodies: '', markSeen: true })

            fetch.on('message', (msg, seqno) => {
              const messagePromise = new Promise<void>((msgResolve) => {
                let uid = seqno

                msg.on('attributes', (attrs) => {
                  if (attrs.uid) {
                    uid = attrs.uid
                    if (uid > this.lastProcessedUid) {
                      this.lastProcessedUid = uid
                    }
                  }
                })

                msg.on('body', (stream) => {
                  simpleParser(stream, (parseErr, mail) => {
                    if (parseErr) {
                      this.logger.error({ err: parseErr, seqno }, 'Failed to parse email message')
                      msgResolve()
                      return
                    }

                    this.processIncomingEmail(mail, uid)
                      .catch((processErr: unknown) => {
                        this.logger.error({ err: processErr, seqno }, 'Failed to process incoming email')
                      })
                      .finally(() => {
                        msgResolve()
                      })
                  })
                })

                msg.once('end', () => {
                  msgResolve()
                })
              })

              pendingMessages.push(messagePromise)
            })

            fetch.once('error', (fetchErr: Error) => {
              this.logger.error({ err: fetchErr }, 'IMAP fetch error')
              cleanup()
            })

            fetch.once('end', () => {
              Promise.all(pendingMessages)
                .catch((err: unknown) => {
                  this.logger.error({ err }, 'Error waiting for message processing')
                })
                .finally(() => {
                  cleanup()
                })
            })
          })
        })
      })

      imap.connect()
    })
  }

  // ===========================================================================
  // Private: Process Incoming Email
  // ===========================================================================

  private async processIncomingEmail(
    mail: Awaited<ReturnType<typeof simpleParser>>,
    uid: number
  ): Promise<void> {
    if (!this.options) return

    // Extract sender information
    const fromAddress = Array.isArray(mail.from?.value)
      ? (mail.from.value[0]?.address ?? '')
      : ''
    const fromName = Array.isArray(mail.from?.value)
      ? (mail.from.value[0]?.name ?? fromAddress)
      : fromAddress

    if (!fromAddress) {
      this.logger.warn({ uid }, 'Received email with no sender address, skipping')
      return
    }

    // Check sender whitelist
    if (
      this.options.allowedSenders &&
      this.options.allowedSenders.length > 0 &&
      !this.options.allowedSenders.includes(fromAddress)
    ) {
      this.logger.warn(
        { sender: fromAddress, uid },
        'Email from non-whitelisted sender rejected'
      )
      return
    }

    // Rate limit check
    if (this.isRateLimited(fromAddress)) {
      this.logger.warn(
        { sender: fromAddress, uid },
        'Email from rate-limited sender rejected'
      )
      return
    }

    // Check email size (approximate via text content)
    const textContent = mail.text ?? ''
    const estimatedSize = Buffer.byteLength(textContent, 'utf8')
    if (estimatedSize > this.options.maxEmailSize) {
      this.logger.warn(
        { sender: fromAddress, uid, estimatedSize, maxSize: this.options.maxEmailSize },
        'Email exceeds maximum size limit, skipping'
      )
      return
    }

    // Determine recipient (channelId) - our own address
    const toAddresses = Array.isArray(mail.to)
      ? mail.to.flatMap((addr) =>
          Array.isArray(addr.value) ? addr.value.map((v) => v.address ?? '') : []
        )
      : Array.isArray(mail.to?.value)
        ? mail.to.value.map((v: { address?: string }) => v.address ?? '')
        : []

    const channelId =
      toAddresses.find((addr) => addr === this.options?.fromAddress) ??
      this.options.fromAddress

    // Extract thread identifiers
    const messageId = typeof mail.messageId === 'string' ? mail.messageId : undefined
    const inReplyTo = typeof mail.inReplyTo === 'string' ? mail.inReplyTo : undefined

    // Build InboundMessage
    const inboundMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.EMAIL,
      channelId,
      userId: fromAddress,
      userName: fromName,
      content: textContent || '[No text body]',
      threadId: messageId,
      replyTo: inReplyTo,
      timestamp: mail.date ?? new Date(),
      metadata: {
        subject: mail.subject ?? '',
        uid,
        messageId,
        inReplyTo,
      },
    }

    // Update session tracking
    this.updateSession(fromAddress, uid)

    this.logger.info(
      {
        sender: fromAddress,
        subject: mail.subject,
        uid,
        messageId,
      },
      'Processing incoming email'
    )

    // Dispatch to all registered handlers
    await this.dispatchToHandlers(inboundMessage)
  }

  // ===========================================================================
  // Private: Handler Dispatch
  // ===========================================================================

  private async dispatchToHandlers(message: InboundMessage): Promise<void> {
    const handlers = Array.from(this.messageHandlers)

    await Promise.all(
      handlers.map(async (handler) => {
        try {
          await handler(message)
        } catch (error) {
          this.logger.error(
            { err: error, messageId: message.id, userId: message.userId },
            'Message handler threw an error'
          )
        }
      })
    )
  }

  // ===========================================================================
  // Private: Session Management
  // ===========================================================================

  private updateSession(emailAddress: string, uid: number): void {
    const existing = this.sessions.get(emailAddress)

    if (existing) {
      this.sessions.set(emailAddress, {
        ...existing,
        lastSeen: new Date(),
        messageCount: existing.messageCount + 1,
        lastUid: uid,
      })
    } else {
      this.sessions.set(emailAddress, {
        emailAddress,
        lastSeen: new Date(),
        messageCount: 1,
        lastUid: uid,
      })
    }
  }

  // ===========================================================================
  // Private: Rate Limiting
  // ===========================================================================

  private isRateLimited(emailAddress: string): boolean {
    const now = Date.now()
    const entry = this.rateLimits.get(emailAddress)

    if (!entry) {
      this.rateLimits.set(emailAddress, { timestamps: [now] })
      return false
    }

    // Filter out timestamps outside the sliding window
    const validTimestamps = entry.timestamps.filter(
      (ts) => now - ts < RATE_LIMIT_WINDOW_MS
    )

    validTimestamps.push(now)
    this.rateLimits.set(emailAddress, { timestamps: validTimestamps })

    return validTimestamps.length > MAX_MESSAGES_PER_MINUTE
  }

  // ===========================================================================
  // Private: Subject Builder
  // ===========================================================================

  private buildReplySubject(message: OutboundMessage): string {
    if (!this.options) return 'Reply'

    const originalSubject =
      typeof message.metadata?.subject === 'string' ? message.metadata.subject : ''

    if (!originalSubject) {
      return `${this.options.subjectPrefix} Message`
    }

    // Avoid double "Re:" prefix
    if (originalSubject.toLowerCase().startsWith('re:')) {
      return `${this.options.subjectPrefix} ${originalSubject}`
    }

    return `${this.options.subjectPrefix} Re: ${originalSubject}`
  }
}
