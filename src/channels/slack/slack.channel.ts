/**
 * Slack Channel Implementation
 *
 * Implements the IChannel interface for Slack bot communication.
 * Uses @slack/bolt for bot management with Socket Mode or HTTP.
 * Features user-based access control, rate limiting, and admin notifications.
 *
 * @module channels/slack/slack.channel
 */

import 'reflect-metadata'
import { injectable } from 'tsyringe'
import { App } from '@slack/bolt'
import { type GenericMessageEvent } from '@slack/types'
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
  type SlackChannelOptions,
  type SlackSession,
  type RateLimitEntry,
  SlackChannelOptionsSchema,
} from './types.js'

// =============================================================================
// Constants
// =============================================================================

const CHANNEL_NAME = 'slack'
const RATE_LIMIT_WINDOW_MS = 60 * 1000 // 1 minute

// =============================================================================
// SlackChannel Implementation
// =============================================================================

/**
 * Slack channel that implements IChannel for Slack bot communication.
 *
 * Supports two modes:
 * - Socket Mode (default): Uses WebSocket connection, no public URL needed.
 * - HTTP Mode: Listens on a configurable port for Slack events.
 */
@injectable()
export class SlackChannel implements IChannel {
  readonly name = CHANNEL_NAME
  readonly type = ChannelType.SLACK

  private _isActive = false
  private app: App | null = null
  private options: SlackChannelOptions | null = null
  private readonly messageHandlers: Set<MessageHandler> = new Set()
  private readonly sessions: Map<string, SlackSession> = new Map()
  private readonly rateLimits: Map<string, RateLimitEntry> = new Map()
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
    this.logger.info({ config: { type: config.type, enabled: config.enabled } }, 'Initializing Slack channel')

    const credentials = config.credentials ?? {}

    if (!credentials.signingSecret) {
      throw new Error('Slack signing secret is required in config.credentials.signingSecret')
    }

    if (!credentials.botToken) {
      throw new Error('Slack bot token is required in config.credentials.botToken')
    }

    const rawOptions: Record<string, unknown> = {
      signingSecret: credentials.signingSecret,
      botToken: credentials.botToken,
      ...(credentials.appToken ? { appToken: credentials.appToken } : {}),
      ...(config.options ?? {}),
    }

    try {
      this.options = SlackChannelOptionsSchema.parse(rawOptions)
    } catch (error) {
      if (error instanceof z.ZodError) {
        throw new Error(`Invalid Slack channel options: ${error.message}`)
      }
      throw error
    }

    // Build App constructor arguments depending on mode
    if (this.options.socketMode) {
      if (!this.options.appToken) {
        throw new Error('Slack appToken is required when socketMode is true')
      }

      this.app = new App({
        token: this.options.botToken,
        signingSecret: this.options.signingSecret,
        socketMode: true,
        appToken: this.options.appToken,
      })
    } else {
      this.app = new App({
        token: this.options.botToken,
        signingSecret: this.options.signingSecret,
      })
    }

    this.registerAppHandlers()

    this.logger.info(
      { socketMode: this.options.socketMode, port: this.options.port },
      'Slack channel initialized successfully'
    )
  }

  // ===========================================================================
  // IChannel: start
  // ===========================================================================

  async start(): Promise<void> {
    if (!this.app || !this.options) {
      throw new Error('Slack channel must be initialized before starting')
    }

    this.logger.info(
      { socketMode: this.options.socketMode },
      'Starting Slack channel'
    )

    if (this.options.socketMode) {
      await this.app.start()
    } else {
      await this.app.start(this.options.port)
    }

    this._isActive = true
    this.logger.info('Slack channel started successfully')

    if (this.options.adminUserId) {
      await this.sendAdminNotification('Agent started and ready to receive messages.')
    }
  }

  // ===========================================================================
  // IChannel: stop
  // ===========================================================================

  async stop(): Promise<void> {
    this.logger.info('Stopping Slack channel')

    if (this.options?.adminUserId) {
      try {
        await this.sendAdminNotification('Agent is shutting down.')
      } catch (error) {
        this.logger.warn({ error }, 'Failed to send shutdown notification to admin')
      }
    }

    if (this.app) {
      await this.app.stop()
      this.app = null
    }

    this._isActive = false
    this.logger.info('Slack channel stopped')
  }

  // ===========================================================================
  // IChannel: send
  // ===========================================================================

  async send(message: OutboundMessage): Promise<void> {
    if (!this.app) {
      throw new Error('Slack channel is not initialized')
    }

    const { channelId } = message
    const content = message.content
    const maxLen = this.options?.maxMessageLength ?? 3000

    try {
      if (content.length <= maxLen) {
        await this.app.client.chat.postMessage({
          channel: channelId,
          text: content,
        })
      } else {
        const chunks = this.splitMessage(content, maxLen)
        for (const chunk of chunks) {
          await this.app.client.chat.postMessage({
            channel: channelId,
            text: chunk,
          })
        }
      }

      this.logger.debug({ channelId, contentLength: content.length }, 'Message sent to Slack channel')
    } catch (error) {
      this.logger.error({ error, channelId }, 'Failed to send message to Slack channel')
      throw new Error(`Failed to send Slack message: ${error instanceof Error ? error.message : String(error)}`)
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
  // Private: App Handler Registration
  // ===========================================================================

  private registerAppHandlers(): void {
    if (!this.app) return

    // Regular messages in channels / DMs
    this.app.message(async ({ message, say: _say }) => {
      const event = message as GenericMessageEvent
      await this.handleIncomingMessage(event)
    })

    // App mentions (@bot-name ...) in channels
    this.app.event('app_mention', async ({ event }) => {
      const mentionEvent = event as {
        user: string
        text: string
        channel: string
        team?: string
        ts: string
        thread_ts?: string
      }
      await this.handleMentionEvent(mentionEvent)
    })

    // Slash command /agent
    this.app.command('/agent', async ({ command, ack, respond }) => {
      await ack()
      await this.handleSlashCommand(command, respond)
    })

    // Global error handler
    this.app.error(async (error) => {
      this.logger.error({ error }, 'Slack Bolt app error')
    })
  }

  // ===========================================================================
  // Private: Event Handlers
  // ===========================================================================

  private async handleIncomingMessage(event: GenericMessageEvent): Promise<void> {
    // Ignore bot messages and message subtypes (edits, deletions, etc.)
    if (event.subtype !== undefined) return
    if (event.bot_id !== undefined) return

    const userId = event.user
    if (!userId) return

    if (!this.isUserAllowed(userId)) {
      this.logger.warn({ userId }, 'Rejected message from unauthorized Slack user')
      return
    }

    if (this.isRateLimited(userId)) {
      this.logger.warn({ userId }, 'Rate limit exceeded for Slack user')
      return
    }

    this.recordRateLimit(userId)

    const channelId = event.channel
    const teamId = (event as unknown as Record<string, string>).team ?? ''
    const text = event.text ?? ''

    this.updateSession(userId, channelId, teamId)

    const inboundMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.SLACK,
      channelId,
      userId,
      userName: this.sessions.get(userId)?.userName ?? userId,
      content: text,
      timestamp: new Date(),
      replyTo: event.thread_ts !== event.ts ? event.thread_ts : undefined,
      metadata: {
        teamId,
        threadTs: event.thread_ts,
        ts: event.ts,
      },
    }

    await this.dispatchMessage(inboundMessage)
  }

  private async handleMentionEvent(event: {
    user: string
    text: string
    channel: string
    team?: string
    ts: string
    thread_ts?: string
  }): Promise<void> {
    const userId = event.user
    if (!userId) return

    if (!this.isUserAllowed(userId)) {
      this.logger.warn({ userId }, 'Rejected app_mention from unauthorized Slack user')
      return
    }

    if (this.isRateLimited(userId)) {
      this.logger.warn({ userId }, 'Rate limit exceeded for Slack user (mention)')
      return
    }

    this.recordRateLimit(userId)

    const channelId = event.channel
    const teamId = event.team ?? ''
    const text = event.text ?? ''

    this.updateSession(userId, channelId, teamId)

    const inboundMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.SLACK,
      channelId,
      userId,
      userName: this.sessions.get(userId)?.userName ?? userId,
      content: text,
      timestamp: new Date(),
      replyTo: event.thread_ts !== event.ts ? event.thread_ts : undefined,
      metadata: {
        teamId,
        threadTs: event.thread_ts,
        ts: event.ts,
        isMention: true,
      },
    }

    await this.dispatchMessage(inboundMessage)
  }

  private async handleSlashCommand(
    command: {
      user_id: string
      user_name: string
      channel_id: string
      team_id: string
      text: string
      command: string
    },
    respond: (text: string) => Promise<void>
  ): Promise<void> {
    const userId = command.user_id
    const userName = command.user_name
    const channelId = command.channel_id
    const teamId = command.team_id
    const text = command.text?.trim() ?? ''

    if (!this.isUserAllowed(userId)) {
      await respond('Access denied. You are not authorized to use this command.')
      return
    }

    if (this.isRateLimited(userId)) {
      await respond('Too many requests. Please wait before sending another command.')
      return
    }

    this.recordRateLimit(userId)
    this.updateSession(userId, channelId, teamId, userName)

    const inboundMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.SLACK,
      channelId,
      userId,
      userName,
      content: text,
      timestamp: new Date(),
      metadata: {
        teamId,
        isSlashCommand: true,
        command: command.command,
      },
    }

    await this.dispatchMessage(inboundMessage)
  }

  // ===========================================================================
  // Private: Message Dispatch
  // ===========================================================================

  private async dispatchMessage(message: InboundMessage): Promise<void> {
    const handlers = Array.from(this.messageHandlers)

    if (handlers.length === 0) {
      this.logger.warn({ messageId: message.id }, 'No message handlers registered, message dropped')
      return
    }

    for (const handler of handlers) {
      try {
        await handler(message)
      } catch (error) {
        this.logger.error({ error, messageId: message.id }, 'Message handler threw an error')
      }
    }
  }

  // ===========================================================================
  // Private: Rate Limiting
  // ===========================================================================

  private isRateLimited(userId: string): boolean {
    const entry = this.rateLimits.get(userId)
    if (!entry) return false

    const now = Date.now()
    const windowStart = now - RATE_LIMIT_WINDOW_MS
    const recentTimestamps = entry.timestamps.filter((t) => t >= windowStart)
    const limit = this.options?.rateLimitPerMinute ?? 20

    return recentTimestamps.length >= limit
  }

  private recordRateLimit(userId: string): void {
    const now = Date.now()
    const windowStart = now - RATE_LIMIT_WINDOW_MS

    const existing = this.rateLimits.get(userId)
    const timestamps = existing
      ? [...existing.timestamps.filter((t) => t >= windowStart), now]
      : [now]

    this.rateLimits.set(userId, { timestamps })
  }

  // ===========================================================================
  // Private: Access Control
  // ===========================================================================

  private isUserAllowed(userId: string): boolean {
    const allowedIds = this.options?.allowedUserIds
    if (!allowedIds || allowedIds.length === 0) return true
    return allowedIds.includes(userId)
  }

  // ===========================================================================
  // Private: Session Management
  // ===========================================================================

  private updateSession(
    userId: string,
    channelId: string,
    teamId: string,
    userName?: string
  ): void {
    const existing = this.sessions.get(userId)
    const resolvedName = userName ?? existing?.userName ?? userId

    const updated: SlackSession = {
      userId,
      userName: resolvedName,
      channelId,
      teamId,
      lastSeen: new Date(),
      messageCount: (existing?.messageCount ?? 0) + 1,
    }

    this.sessions.set(userId, updated)
  }

  // ===========================================================================
  // Private: Admin Notifications
  // ===========================================================================

  private async sendAdminNotification(text: string): Promise<void> {
    if (!this.app || !this.options?.adminUserId) return

    try {
      await this.app.client.chat.postMessage({
        channel: this.options.adminUserId,
        text: `[Admin] ${text}`,
      })
    } catch (error) {
      this.logger.warn({ error, adminUserId: this.options.adminUserId }, 'Failed to send admin notification')
    }
  }

  // ===========================================================================
  // Private: Utilities
  // ===========================================================================

  private splitMessage(content: string, maxLen: number): string[] {
    const chunks: string[] = []
    let remaining = content

    while (remaining.length > 0) {
      if (remaining.length <= maxLen) {
        chunks.push(remaining)
        break
      }

      // Prefer splitting at a newline boundary
      let splitAt = remaining.lastIndexOf('\n', maxLen)
      if (splitAt <= 0) {
        splitAt = maxLen
      }

      chunks.push(remaining.slice(0, splitAt))
      remaining = remaining.slice(splitAt).trimStart()
    }

    return chunks
  }
}
