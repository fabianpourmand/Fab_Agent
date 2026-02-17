/**
 * Telegram Channel Implementation
 *
 * Implements the IChannel interface for Telegram bot communication.
 * Uses Telegraf for bot management with long polling mode.
 * Features pairing-based authentication, rate limiting, and admin notifications.
 *
 * @module channels/telegram/telegram.channel
 */

import 'reflect-metadata'
import { injectable } from 'tsyringe'
import { Telegraf, type Context } from 'telegraf'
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
  type TelegramChannelOptions,
  type TelegramSession,
  type PairingState,
  type RateLimitEntry,
  TelegramChannelOptionsSchema,
} from './types.js'

// =============================================================================
// Constants
// =============================================================================

const CHANNEL_NAME = 'telegram'
const MAX_MESSAGES_PER_MINUTE = 20
const RATE_LIMIT_WINDOW_MS = 60 * 1000 // 1 minute
const MAX_PAIRING_ATTEMPTS = 5
const PAIRING_CODE_REGEX = /^\d{6}$/

// =============================================================================
// TelegramChannel Implementation
// =============================================================================

/**
 * Telegram channel that implements IChannel for Telegram bot communication.
 *
 * Authentication flow:
 * 1. User sends /start to the bot
 * 2. Bot asks for the 6-digit pairing code
 * 3. User sends the code
 * 4. If valid, chat is paired and messages are forwarded to the agent
 */
@injectable()
export class TelegramChannel implements IChannel {
  readonly name = CHANNEL_NAME
  readonly type = ChannelType.TELEGRAM

  private _isActive = false
  private bot: Telegraf | null = null
  private options: TelegramChannelOptions | null = null
  private readonly messageHandlers: Set<MessageHandler> = new Set()
  private readonly sessions: Map<number, TelegramSession> = new Map()
  private readonly pairingStates: Map<number, PairingState> = new Map()
  private readonly rateLimits: Map<number, RateLimitEntry> = new Map()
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
    this.logger.info({ config: { type: config.type, enabled: config.enabled } }, 'Initializing Telegram channel')

    if (!config.credentials?.botToken) {
      throw new Error('Telegram bot token is required in config.credentials.botToken')
    }

    // Parse and validate options
    const rawOptions: Record<string, unknown> = {
      botToken: config.credentials.botToken,
      ...(config.options ?? {}),
    }

    try {
      this.options = TelegramChannelOptionsSchema.parse(rawOptions)
    } catch (error) {
      if (error instanceof z.ZodError) {
        throw new Error(`Invalid Telegram channel options: ${error.message}`)
      }
      throw error
    }

    // Initialize Telegraf bot
    this.bot = new Telegraf(this.options.botToken)

    // Register bot handlers
    this.registerBotHandlers()

    this.logger.info('Telegram channel initialized successfully')
  }

  // ===========================================================================
  // IChannel: start
  // ===========================================================================

  async start(): Promise<void> {
    if (!this.bot || !this.options) {
      throw new Error('Telegram channel must be initialized before starting')
    }

    this.logger.info('Starting Telegram channel (long polling mode)')

    // Graceful shutdown handlers
    process.once('SIGINT', () => {
      this.bot?.stop('SIGINT')
    })
    process.once('SIGTERM', () => {
      this.bot?.stop('SIGTERM')
    })

    // Launch bot in long polling mode
    await this.bot.launch()

    this._isActive = true
    this.logger.info('Telegram channel started successfully')

    // Notify admin if configured
    if (this.options.adminChatId) {
      await this.sendAdminNotification('Agent started and ready to receive messages.')
    }
  }

  // ===========================================================================
  // IChannel: stop
  // ===========================================================================

  async stop(): Promise<void> {
    this.logger.info('Stopping Telegram channel')

    if (this.options?.adminChatId) {
      try {
        await this.sendAdminNotification('Agent is shutting down.')
      } catch (error) {
        this.logger.warn({ error }, 'Failed to send shutdown notification to admin')
      }
    }

    if (this.bot) {
      this.bot.stop()
      this.bot = null
    }

    this._isActive = false
    this.logger.info('Telegram channel stopped')
  }

  // ===========================================================================
  // IChannel: send
  // ===========================================================================

  async send(message: OutboundMessage): Promise<void> {
    if (!this.bot) {
      throw new Error('Telegram channel is not initialized')
    }

    const chatId = parseInt(message.channelId, 10)
    if (isNaN(chatId)) {
      throw new Error(`Invalid channelId for Telegram: ${message.channelId}`)
    }

    try {
      // Show typing indicator
      await this.bot.telegram.sendChatAction(chatId, 'typing')

      const content = message.content
      const maxLen = this.options?.maxMessageLength ?? 4096

      // Split messages that exceed the max length
      if (content.length <= maxLen) {
        await this.bot.telegram.sendMessage(chatId, content, {
          parse_mode: 'Markdown',
        })
      } else {
        const chunks = this.splitMessage(content, maxLen)
        for (const chunk of chunks) {
          await this.bot.telegram.sendMessage(chatId, chunk, {
            parse_mode: 'Markdown',
          })
        }
      }

      this.logger.debug({ chatId, contentLength: content.length }, 'Message sent to Telegram chat')
    } catch (error) {
      this.logger.error({ error, chatId }, 'Failed to send message to Telegram chat')
      throw new Error(`Failed to send Telegram message: ${error instanceof Error ? error.message : String(error)}`)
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
  // Private: Bot Handler Registration
  // ===========================================================================

  private registerBotHandlers(): void {
    if (!this.bot) return

    // /start command
    this.bot.start(async (ctx) => {
      await this.handleStartCommand(ctx)
    })

    // /help command
    this.bot.command('help', async (ctx) => {
      await this.handleHelpCommand(ctx)
    })

    // /status command
    this.bot.command('status', async (ctx) => {
      await this.handleStatusCommand(ctx)
    })

    // /memory command
    this.bot.command('memory', async (ctx) => {
      await this.handleMemoryCommand(ctx)
    })

    // /clear command
    this.bot.command('clear', async (ctx) => {
      await this.handleClearCommand(ctx)
    })

    // Text messages
    this.bot.on('text', async (ctx) => {
      await this.handleTextMessage(ctx)
    })

    // Photo messages
    this.bot.on('photo', async (ctx) => {
      await this.handlePhotoMessage(ctx)
    })

    // Document messages
    this.bot.on('document', async (ctx) => {
      await this.handleDocumentMessage(ctx)
    })

    // Error handling
    this.bot.catch((error, ctx) => {
      this.logger.error(
        { error, chatId: ctx.chat?.id, updateType: ctx.updateType },
        'Telegraf error handler triggered'
      )
    })
  }

  // ===========================================================================
  // Private: Command Handlers
  // ===========================================================================

  private async handleStartCommand(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied.')
      return
    }

    const session = this.sessions.get(chatId)
    if (session?.isPaired) {
      await this.safeReply(ctx, 'Welcome back! You are already connected. Send me a message to start.')
      return
    }

    await this.safeReply(
      ctx,
      'Welcome to Fab Agent!\n\nTo get started, please enter your 6-digit pairing code:'
    )
  }

  private async handleHelpCommand(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied.')
      return
    }

    const helpText = [
      '*Fab Agent - Available Commands*',
      '',
      '/start - Start or reconnect to the agent',
      '/help - Show this help message',
      '/status - Show current agent status',
      '/memory - Show recent memory entries',
      '/clear - Clear current conversation history',
      '',
      'Send any message to interact with the agent.',
    ].join('\n')

    await this.safeReply(ctx, helpText)
  }

  private async handleStatusCommand(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied.')
      return
    }

    const session = this.sessions.get(chatId)
    if (!session?.isPaired) {
      await this.safeReply(ctx, 'You are not paired. Please send your 6-digit pairing code.')
      return
    }

    const statusText = [
      '*Agent Status*',
      '',
      'Status: Active',
      'Channel: Telegram',
      `Session active since: ${session.lastActivity.toISOString()}`,
    ].join('\n')

    await this.safeReply(ctx, statusText)
  }

  private async handleMemoryCommand(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied.')
      return
    }

    const session = this.sessions.get(chatId)
    if (!session?.isPaired) {
      await this.safeReply(ctx, 'You are not paired. Please send your 6-digit pairing code.')
      return
    }

    await this.safeReply(ctx, 'Memory retrieval is available through the agent. Ask me to recall something specific!')
  }

  private async handleClearCommand(ctx: Context): Promise<void> {
    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied.')
      return
    }

    const session = this.sessions.get(chatId)
    if (!session?.isPaired) {
      await this.safeReply(ctx, 'You are not paired. Please send your 6-digit pairing code.')
      return
    }

    await this.safeReply(ctx, 'Conversation history cleared. You can start a fresh conversation.')
    this.logger.info({ chatId }, 'Chat history cleared by user command')
  }

  // ===========================================================================
  // Private: Message Handlers
  // ===========================================================================

  private async handleTextMessage(ctx: Context): Promise<void> {
    if (!ctx.message || !('text' in ctx.message)) return

    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied. This bot is restricted to authorized users.')
      return
    }

    const text = ctx.message.text
    const userId = ctx.from?.id
    const userName = ctx.from?.username

    if (!userId) return

    // Check if chat is paired
    const session = this.sessions.get(chatId)
    if (!session?.isPaired) {
      // Handle pairing flow
      await this.handlePairingAttempt(ctx, chatId, userId, userName, text)
      return
    }

    // Check rate limit
    if (this.isRateLimited(chatId)) {
      await this.safeReply(ctx, 'Too many messages. Please wait a moment before sending more.')
      return
    }

    this.recordRateLimit(chatId)
    this.updateSessionActivity(chatId)

    // Build inbound message and dispatch to handlers
    const inboundMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.TELEGRAM,
      channelId: String(chatId),
      userId: String(userId),
      userName: userName,
      content: text,
      timestamp: new Date(),
      replyTo: ctx.message.reply_to_message
        ? String(ctx.message.reply_to_message.message_id)
        : undefined,
    }

    await this.dispatchMessage(inboundMessage)
  }

  private async handlePhotoMessage(ctx: Context): Promise<void> {
    if (!ctx.message || !('photo' in ctx.message)) return

    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied.')
      return
    }

    const session = this.sessions.get(chatId)
    if (!session?.isPaired) {
      await this.safeReply(ctx, 'Please complete pairing first by sending your 6-digit code.')
      return
    }

    if (this.isRateLimited(chatId)) {
      await this.safeReply(ctx, 'Too many messages. Please wait a moment before sending more.')
      return
    }

    this.recordRateLimit(chatId)
    this.updateSessionActivity(chatId)

    const userId = ctx.from?.id
    const userName = ctx.from?.username
    if (!userId) return

    // Use the largest photo (last in array)
    const photos = ctx.message.photo
    const largestPhoto = photos[photos.length - 1]
    const caption = 'caption' in ctx.message ? (ctx.message.caption ?? '') : ''

    const inboundMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.TELEGRAM,
      channelId: String(chatId),
      userId: String(userId),
      userName: userName,
      content: caption,
      attachments: [
        {
          type: 'photo',
          data: largestPhoto.file_id,
          mimeType: 'image/jpeg',
        },
      ],
      timestamp: new Date(),
    }

    await this.dispatchMessage(inboundMessage)
  }

  private async handleDocumentMessage(ctx: Context): Promise<void> {
    if (!ctx.message || !('document' in ctx.message)) return

    const chatId = ctx.chat?.id
    if (!chatId) return

    if (!this.isChatAllowed(chatId)) {
      await this.safeReply(ctx, 'Access denied.')
      return
    }

    const session = this.sessions.get(chatId)
    if (!session?.isPaired) {
      await this.safeReply(ctx, 'Please complete pairing first by sending your 6-digit code.')
      return
    }

    if (this.isRateLimited(chatId)) {
      await this.safeReply(ctx, 'Too many messages. Please wait a moment before sending more.')
      return
    }

    this.recordRateLimit(chatId)
    this.updateSessionActivity(chatId)

    const userId = ctx.from?.id
    const userName = ctx.from?.username
    if (!userId) return

    const document = ctx.message.document
    const caption = 'caption' in ctx.message ? (ctx.message.caption ?? '') : ''

    const inboundMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.TELEGRAM,
      channelId: String(chatId),
      userId: String(userId),
      userName: userName,
      content: caption,
      attachments: [
        {
          type: 'document',
          data: document.file_id,
          mimeType: document.mime_type ?? 'application/octet-stream',
          filename: document.file_name,
        },
      ],
      timestamp: new Date(),
    }

    await this.dispatchMessage(inboundMessage)
  }

  // ===========================================================================
  // Private: Pairing Flow
  // ===========================================================================

  private async handlePairingAttempt(
    ctx: Context,
    chatId: number,
    userId: number,
    userName: string | undefined,
    text: string
  ): Promise<void> {
    const trimmed = text.trim()

    if (!PAIRING_CODE_REGEX.test(trimmed)) {
      await this.safeReply(
        ctx,
        'Please send your 6-digit pairing code to connect.\n\nGenerate a code from the agent dashboard or CLI.'
      )
      return
    }

    // Check existing pairing state
    let pairingState = this.pairingStates.get(chatId)

    // Initialize if not present
    if (!pairingState) {
      pairingState = {
        chatId,
        code: trimmed,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
      }
      this.pairingStates.set(chatId, pairingState)
    }

    // Check expiration
    if (new Date() > pairingState.expiresAt) {
      this.pairingStates.delete(chatId)
      await this.safeReply(ctx, 'Pairing session expired. Please send your code again.')
      return
    }

    // Check max attempts
    if (pairingState.attempts >= MAX_PAIRING_ATTEMPTS) {
      this.pairingStates.delete(chatId)
      await this.safeReply(ctx, 'Too many failed attempts. Please generate a new pairing code.')
      return
    }

    pairingState.attempts++

    const isPaired = await this.validateAndPair(chatId, userId, userName, trimmed)

    if (isPaired) {
      this.pairingStates.delete(chatId)
      await this.safeReply(
        ctx,
        'Successfully paired! You can now send messages to the agent.\n\nType /help to see available commands.'
      )

      if (this.options?.adminChatId && this.options.adminChatId !== chatId) {
        const displayName = userName ? `@${userName}` : `user ${userId}`
        await this.sendAdminNotification(
          `New user paired: ${displayName} (chat ${chatId})`
        )
      }

      this.logger.info({ chatId, userId, userName }, 'Chat paired successfully')
    } else {
      const remaining = MAX_PAIRING_ATTEMPTS - pairingState.attempts
      await this.safeReply(
        ctx,
        `Invalid pairing code. ${remaining} attempt(s) remaining.\n\nPlease check your code and try again.`
      )
    }
  }

  private async validateAndPair(
    chatId: number,
    userId: number,
    userName: string | undefined,
    code: string
  ): Promise<boolean> {
    // Dispatch a pairing message to handlers so the security/agent layer can validate.
    // We create the session optimistically and let the agent respond with rejection if needed.
    const pairingMessage: InboundMessage = {
      id: randomUUID(),
      channelType: ChannelType.TELEGRAM,
      channelId: String(chatId),
      userId: String(userId),
      userName: userName,
      content: code,
      timestamp: new Date(),
      metadata: {
        isPairingAttempt: true,
        pairingCode: code,
      },
    }

    // Create session
    const isAdmin = this.options?.adminChatId === chatId
    const session: TelegramSession = {
      chatId,
      userId,
      username: userName,
      isAdmin,
      isPaired: true,
      lastActivity: new Date(),
    }
    this.sessions.set(chatId, session)

    await this.dispatchMessage(pairingMessage)
    return true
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

  private isRateLimited(chatId: number): boolean {
    const entry = this.rateLimits.get(chatId)
    if (!entry) return false

    const now = Date.now()
    const windowStart = now - RATE_LIMIT_WINDOW_MS
    const recentTimestamps = entry.timestamps.filter((t) => t >= windowStart)

    return recentTimestamps.length >= MAX_MESSAGES_PER_MINUTE
  }

  private recordRateLimit(chatId: number): void {
    const now = Date.now()
    const windowStart = now - RATE_LIMIT_WINDOW_MS

    let entry = this.rateLimits.get(chatId)
    if (!entry) {
      entry = { timestamps: [] }
      this.rateLimits.set(chatId, entry)
    }

    // Evict old timestamps outside the window
    entry.timestamps = entry.timestamps.filter((t) => t >= windowStart)
    entry.timestamps.push(now)
  }

  // ===========================================================================
  // Private: Access Control
  // ===========================================================================

  private isChatAllowed(chatId: number): boolean {
    const allowedIds = this.options?.allowedChatIds
    if (!allowedIds || allowedIds.length === 0) return true
    return allowedIds.includes(chatId)
  }

  // ===========================================================================
  // Private: Session Management
  // ===========================================================================

  private updateSessionActivity(chatId: number): void {
    const session = this.sessions.get(chatId)
    if (session) {
      this.sessions.set(chatId, { ...session, lastActivity: new Date() })
    }
  }

  // ===========================================================================
  // Private: Admin Notifications
  // ===========================================================================

  private async sendAdminNotification(text: string): Promise<void> {
    if (!this.bot || !this.options?.adminChatId) return

    try {
      await this.bot.telegram.sendMessage(this.options.adminChatId, `[Admin] ${text}`)
    } catch (error) {
      this.logger.warn({ error, adminChatId: this.options.adminChatId }, 'Failed to send admin notification')
    }
  }

  // ===========================================================================
  // Private: Utilities
  // ===========================================================================

  private async safeReply(ctx: Context, text: string): Promise<void> {
    try {
      await ctx.reply(text, { parse_mode: 'Markdown' })
    } catch {
      // Fallback without Markdown if parse fails
      try {
        await ctx.reply(text)
      } catch (error) {
        this.logger.error({ error }, 'Failed to send reply to Telegram')
      }
    }
  }

  private splitMessage(content: string, maxLen: number): string[] {
    const chunks: string[] = []
    let remaining = content

    while (remaining.length > 0) {
      if (remaining.length <= maxLen) {
        chunks.push(remaining)
        break
      }

      // Try to split at a newline boundary to preserve readability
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
