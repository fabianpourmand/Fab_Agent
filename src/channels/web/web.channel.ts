/**
 * Web Channel
 *
 * Implements the IChannel interface for web-based communication via:
 * - HTTP REST endpoints (POST /api/chat, GET /api/health, etc.)
 * - Server-Sent Events (GET /api/chat/stream) for streaming responses
 * - WebSocket (/ws) for real-time bidirectional communication
 *
 * Uses Fastify as the HTTP server with @fastify/cors and @fastify/websocket plugins.
 *
 * @module channels/web/web.channel
 */

import 'reflect-metadata'
import { injectable } from 'tsyringe'
import { randomUUID } from 'crypto'
import Fastify, { type FastifyInstance, type FastifyRequest, type FastifyReply } from 'fastify'
import fastifyCors from '@fastify/cors'
import fastifyWebsocket from '@fastify/websocket'
import type { WebSocket } from 'ws'
import type { Logger } from 'pino'

import { createChannelLogger } from '@observability/logger.js'
import {
  ChannelType,
  type IChannel,
  type ChannelConfig,
  type InboundMessage,
  type OutboundMessage,
  type MessageHandler,
} from '@core/interfaces/index.js'

import type {
  WebClient,
  WebChannelOptions,
  SSEEvent,
  SSEEventType,
} from './types.js'
import {
  ChatRequestSchema,
  MemorySearchQuerySchema,
  WSInboundMessageSchema,
  type WebSocketMessage,
} from './types.js'

// =============================================================================
// Constants
// =============================================================================

const CHANNEL_NAME = 'web'
const DEFAULT_PORT = 3000
const DEFAULT_HOST = '0.0.0.0'
const DEFAULT_SSE_KEEPALIVE_MS = 30_000
const DEFAULT_WS_PING_INTERVAL_MS = 25_000
const DEFAULT_MAX_MESSAGE_SIZE = 10 * 1024 // 10 KB
const AGENT_VERSION = '1.0.0'

// =============================================================================
// WebChannel Implementation
// =============================================================================

/**
 * WebChannel - HTTP/SSE/WebSocket based communication channel
 *
 * Provides a web interface for interacting with the agent system via:
 * 1. REST API (POST /api/chat) - request/response
 * 2. SSE (GET /api/chat/stream) - streaming responses
 * 3. WebSocket (/ws) - bidirectional real-time messaging
 */
@injectable()
export class WebChannel implements IChannel {
  readonly name = CHANNEL_NAME
  readonly type = ChannelType.WEB

  private _isActive = false
  private server: FastifyInstance | null = null
  private config: ChannelConfig | null = null
  private options: WebChannelOptions = {}
  private readonly messageHandlers = new Set<MessageHandler>()
  private readonly clients = new Map<string, WebClient>()
  private readonly logger: Logger
  private sseKeepaliveTimer: NodeJS.Timeout | null = null
  private wsPingTimer: NodeJS.Timeout | null = null
  private startTime: number = Date.now()
  private readonly rateLimitCounters = new Map<string, { requests: number; windowStart: number }>()

  constructor() {
    this.logger = createChannelLogger(CHANNEL_NAME)
  }

  // ===========================================================================
  // IChannel Interface Properties
  // ===========================================================================

  get isActive(): boolean {
    return this._isActive
  }

  // ===========================================================================
  // IChannel Interface Methods
  // ===========================================================================

  /**
   * Initialize the channel with configuration
   */
  async initialize(config: ChannelConfig): Promise<void> {
    this.config = config
    this.options = this.parseOptions(config)
    this.logger.info({ port: this.options.port, host: this.options.host }, 'WebChannel initialized')
  }

  /**
   * Start the Fastify HTTP server and register routes
   */
  async start(): Promise<void> {
    if (this._isActive) {
      this.logger.warn('WebChannel already active')
      return
    }

    this.startTime = Date.now()

    this.server = Fastify({
      logger: false,
      bodyLimit: this.options.maxMessageSize ?? DEFAULT_MAX_MESSAGE_SIZE,
    })

    await this.registerPlugins()
    this.registerRoutes()

    const port = this.options.port ?? DEFAULT_PORT
    const host = this.options.host ?? DEFAULT_HOST

    await this.server.listen({ port, host })
    this._isActive = true

    this.startKeepaliveTimers()

    this.logger.info({ port, host }, 'WebChannel HTTP server started')
  }

  /**
   * Stop the Fastify server and clean up all connections
   */
  async stop(): Promise<void> {
    if (!this._isActive) {
      return
    }

    this.logger.info('Stopping WebChannel...')

    this.stopKeepaliveTimers()

    // Close all active connections
    for (const [sessionId, client] of this.clients) {
      try {
        if (client.connectionType === 'sse' && client.sseResponse) {
          this.sendSSEEvent(client, 'disconnected', { status: 'server_shutdown' })
          client.sseResponse.end()
        } else if (client.connectionType === 'websocket' && client.websocket) {
          const disconnectMsg: WebSocketMessage = {
            type: 'status',
            payload: { status: 'server_shutdown' },
            timestamp: new Date().toISOString(),
          }
          client.websocket.send(JSON.stringify(disconnectMsg))
          client.websocket.close()
        }
      } catch (err) {
        this.logger.debug({ sessionId, err }, 'Error closing client connection')
      }
    }

    this.clients.clear()

    if (this.server) {
      await this.server.close()
      this.server = null
    }

    this._isActive = false
    this.logger.info('WebChannel stopped')
  }

  /**
   * Send an outbound message to a connected client
   */
  async send(message: OutboundMessage): Promise<void> {
    const targetChannelId = message.channelId
    const targetUserId = message.userId

    // Find matching client(s)
    const matchingClients = [...this.clients.values()].filter((client) => {
      if (targetChannelId && client.channelId !== targetChannelId) return false
      if (targetUserId && client.userId !== targetUserId) return false
      return true
    })

    if (matchingClients.length === 0) {
      this.logger.debug({ channelId: targetChannelId, userId: targetUserId }, 'No connected clients for outbound message')
      return
    }

    for (const client of matchingClients) {
      try {
        if (client.connectionType === 'sse' && client.sseResponse?.writable) {
          this.sendSSEEvent(client, 'message', {
            content: message.content,
            messageId: randomUUID(),
          })
        } else if (client.connectionType === 'websocket' && client.websocket) {
          const wsMsg: WebSocketMessage = {
            type: 'message',
            payload: {
              content: message.content,
              userId: message.userId,
              channelId: message.channelId,
              messageId: randomUUID(),
            },
            timestamp: new Date().toISOString(),
          }
          client.websocket.send(JSON.stringify(wsMsg))
        }

        client.lastActiveAt = new Date()
        this.logger.debug({ sessionId: client.sessionId, contentLength: message.content.length }, 'Message sent to client')
      } catch (err) {
        this.logger.error({ sessionId: client.sessionId, err }, 'Failed to send message to client')
        this.clients.delete(client.sessionId)
      }
    }
  }

  /**
   * Register a message handler
   */
  onMessage(handler: MessageHandler): void {
    this.messageHandlers.add(handler)
  }

  /**
   * Remove a message handler
   */
  offMessage(handler: MessageHandler): void {
    this.messageHandlers.delete(handler)
  }

  // ===========================================================================
  // Private: Plugin Registration
  // ===========================================================================

  private async registerPlugins(): Promise<void> {
    if (!this.server) return

    // CORS
    const corsOrigins = this.options.corsOrigins ?? true
    await this.server.register(fastifyCors, {
      origin: corsOrigins,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Cache-Control', 'Accept'],
      credentials: true,
    })

    // WebSocket
    await this.server.register(fastifyWebsocket, {
      options: {
        maxPayload: this.options.maxMessageSize ?? DEFAULT_MAX_MESSAGE_SIZE,
      },
    })
  }

  // ===========================================================================
  // Private: Route Registration
  // ===========================================================================

  private registerRoutes(): void {
    if (!this.server) return

    // Health check (no auth)
    this.server.get('/api/health', this.handleHealth.bind(this))

    // Agent status (no auth)
    this.server.get('/api/status', this.handleStatus.bind(this))

    // REST chat endpoint (auth if configured)
    this.server.post('/api/chat', {
      preHandler: [this.authMiddleware.bind(this)],
    }, this.handleChat.bind(this))

    // SSE streaming endpoint (auth if configured)
    this.server.get('/api/chat/stream', {
      preHandler: [this.authMiddleware.bind(this)],
    }, this.handleSSEStream.bind(this))

    // Memory search endpoint (auth if configured)
    this.server.get('/api/memory/search', {
      preHandler: [this.authMiddleware.bind(this)],
    }, this.handleMemorySearch.bind(this))

    // WebSocket endpoint
    this.server.register(async (fastify) => {
      fastify.get('/ws', { websocket: true }, (socket: WebSocket, request: FastifyRequest) => {
        this.handleWebSocket(socket, request)
      })
    })

    this.logger.debug('Routes registered')
  }

  // ===========================================================================
  // Private: Auth Middleware
  // ===========================================================================

  private async authMiddleware(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    if (!this.options.requireAuth || !this.options.authToken) {
      return
    }

    const authHeader = request.headers.authorization
    if (!authHeader?.startsWith('Bearer ')) {
      await reply.code(401).send({
        success: false,
        error: 'Unauthorized: Bearer token required',
        code: 'UNAUTHORIZED',
        timestamp: new Date().toISOString(),
      })
      return
    }

    const token = authHeader.slice('Bearer '.length)
    if (token !== this.options.authToken) {
      await reply.code(401).send({
        success: false,
        error: 'Unauthorized: Invalid token',
        code: 'INVALID_TOKEN',
        timestamp: new Date().toISOString(),
      })
    }
  }

  // ===========================================================================
  // Private: Route Handlers
  // ===========================================================================

  private async handleHealth(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await reply.send({
      status: 'ok',
      uptime: Math.floor((Date.now() - this.startTime) / 1000),
      version: this.options.agentVersion ?? AGENT_VERSION,
      timestamp: new Date().toISOString(),
    })
  }

  private async handleStatus(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await reply.send({
      channel: {
        name: this.name,
        type: this.type,
        active: this._isActive,
        connectedClients: this.clients.size,
      },
      server: {
        uptime: Math.floor((Date.now() - this.startTime) / 1000),
        port: this.options.port ?? DEFAULT_PORT,
        host: this.options.host ?? DEFAULT_HOST,
      },
      timestamp: new Date().toISOString(),
    })
  }

  private async handleChat(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parseResult = ChatRequestSchema.safeParse(request.body)
    if (!parseResult.success) {
      await reply.code(400).send({
        success: false,
        error: parseResult.error.issues.map((i) => i.message).join(', '),
        code: 'VALIDATION_ERROR',
        timestamp: new Date().toISOString(),
      })
      return
    }

    const { userId, content, channelId, userName, replyTo, threadId, metadata } = parseResult.data
    const messageId = randomUUID()
    const sessionId = randomUUID()

    // Check rate limiting (keyed by userId for REST)
    if (!this.checkRateLimit(`rest:${userId}`)) {
      await reply.code(429).send({
        success: false,
        error: 'Rate limit exceeded',
        code: 'RATE_LIMIT_EXCEEDED',
        timestamp: new Date().toISOString(),
      })
      return
    }

    const inboundMessage: InboundMessage = {
      id: messageId,
      channelType: ChannelType.WEB,
      channelId: channelId ?? sessionId,
      userId,
      userName,
      content,
      replyTo,
      threadId,
      timestamp: new Date(),
      metadata: { ...metadata, sessionId, connectionType: 'rest' },
    }

    this.logger.info({ messageId, userId, contentLength: content.length }, 'REST chat message received')

    try {
      await this.dispatchToHandlers(inboundMessage)
      await reply.send({
        success: true,
        messageId,
        sessionId,
        timestamp: new Date().toISOString(),
      })
    } catch (err) {
      this.logger.error({ messageId, err }, 'Error processing chat message')
      await reply.code(500).send({
        success: false,
        error: 'Internal server error processing message',
        code: 'PROCESSING_ERROR',
        timestamp: new Date().toISOString(),
      })
    }
  }

  private async handleSSEStream(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const query = request.query as Record<string, string>
    const userId = query['userId'] ?? randomUUID()
    const channelId = query['channelId'] ?? randomUUID()
    const sessionId = randomUUID()

    // Set SSE headers
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    })

    const client: WebClient = {
      sessionId,
      userId,
      channelId,
      connectedAt: new Date(),
      lastActiveAt: new Date(),
      connectionType: 'sse',
      sseResponse: {
        write: (data: string) => reply.raw.write(data),
        end: () => reply.raw.end(),
        get writable() {
          return !reply.raw.writableEnded
        },
      },
      rateLimit: {
        requests: 0,
        windowStart: Date.now(),
      },
    }

    this.clients.set(sessionId, client)
    this.logger.info({ sessionId, userId }, 'SSE client connected')

    // Send connected event
    this.sendSSEEvent(client, 'connected', { sessionId, userId, channelId })

    // Handle client disconnect
    request.raw.on('close', () => {
      this.clients.delete(sessionId)
      this.logger.info({ sessionId, userId }, 'SSE client disconnected')
    })

    request.raw.on('error', (err: Error) => {
      this.logger.error({ sessionId, err }, 'SSE client error')
      this.clients.delete(sessionId)
    })

    // Keep the connection alive by waiting for close
    await new Promise<void>((resolve) => {
      request.raw.on('close', resolve)
    })
  }

  private async handleMemorySearch(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const parseResult = MemorySearchQuerySchema.safeParse(request.query)
    if (!parseResult.success) {
      await reply.code(400).send({
        success: false,
        error: parseResult.error.issues.map((i) => i.message).join(', '),
        code: 'VALIDATION_ERROR',
        timestamp: new Date().toISOString(),
      })
      return
    }

    const { q, limit } = parseResult.data
    const searchStart = Date.now()

    this.logger.debug({ query: q, limit }, 'Memory search requested')

    // Dispatch as a special memory search message to registered handlers
    const messageId = randomUUID()
    const inboundMessage: InboundMessage = {
      id: messageId,
      channelType: ChannelType.WEB,
      channelId: 'memory-search',
      userId: 'system',
      content: q,
      timestamp: new Date(),
      metadata: {
        type: 'memory_search',
        limit: limit ?? 10,
      },
    }

    try {
      await this.dispatchToHandlers(inboundMessage)
    } catch (err) {
      this.logger.debug({ err }, 'Memory search dispatch (handlers may handle async)')
    }

    // Return base response; actual results are delivered via SSE/WS in integrations
    await reply.send({
      success: true,
      query: q,
      results: [],
      totalCount: 0,
      queryTimeMs: Date.now() - searchStart,
      timestamp: new Date().toISOString(),
    })
  }

  private handleWebSocket(socket: WebSocket, request: FastifyRequest): void {
    const query = request.query as Record<string, string>
    const userId = query['userId'] ?? randomUUID()
    const channelId = query['channelId'] ?? randomUUID()
    const sessionId = randomUUID()

    const client: WebClient = {
      sessionId,
      userId,
      channelId,
      connectedAt: new Date(),
      lastActiveAt: new Date(),
      connectionType: 'websocket',
      websocket: {
        send: (data: string) => socket.send(data),
        close: () => socket.close(),
        get readyState() {
          return socket.readyState
        },
      },
      rateLimit: {
        requests: 0,
        windowStart: Date.now(),
      },
    }

    this.clients.set(sessionId, client)
    this.logger.info({ sessionId, userId }, 'WebSocket client connected')

    // Send connected confirmation
    const connectedMsg: WebSocketMessage = {
      type: 'connected',
      payload: { sessionId, userId, channelId },
      timestamp: new Date().toISOString(),
    }
    socket.send(JSON.stringify(connectedMsg))

    // Handle incoming messages
    socket.on('message', (rawData: Buffer | string) => {
      void this.processWebSocketMessage(socket, client, rawData.toString())
    })

    socket.on('close', () => {
      this.clients.delete(sessionId)
      this.logger.info({ sessionId, userId }, 'WebSocket client disconnected')
    })

    socket.on('error', (err: Error) => {
      this.logger.error({ sessionId, err }, 'WebSocket client error')
      this.clients.delete(sessionId)
    })
  }

  private async processWebSocketMessage(socket: WebSocket, client: WebClient, rawData: string): Promise<void> {
    const { sessionId } = client

    try {
      const parsed = JSON.parse(rawData) as unknown
      const parseResult = WSInboundMessageSchema.safeParse(parsed)

      if (!parseResult.success) {
        const errMsg: WebSocketMessage = {
          type: 'error',
          payload: { error: 'Invalid message format' },
          timestamp: new Date().toISOString(),
        }
        socket.send(JSON.stringify(errMsg))
        return
      }

      const wsMessage = parseResult.data
      client.lastActiveAt = new Date()

      if (wsMessage.type === 'ping') {
        const pongMsg: WebSocketMessage = {
          type: 'pong',
          timestamp: new Date().toISOString(),
        }
        socket.send(JSON.stringify(pongMsg))
        return
      }

      if (wsMessage.type === 'status') {
        const statusMsg: WebSocketMessage = {
          type: 'status',
          payload: {
            status: 'ok',
            uptime: Math.floor((Date.now() - this.startTime) / 1000),
            version: this.options.agentVersion ?? AGENT_VERSION,
          },
          timestamp: new Date().toISOString(),
        }
        socket.send(JSON.stringify(statusMsg))
        return
      }

      if (wsMessage.type === 'message' && wsMessage.payload?.content) {
        if (!this.checkRateLimit(sessionId)) {
          const rateLimitMsg: WebSocketMessage = {
            type: 'error',
            payload: { error: 'Rate limit exceeded' },
            timestamp: new Date().toISOString(),
          }
          socket.send(JSON.stringify(rateLimitMsg))
          return
        }

        const messageId = randomUUID()
        const inboundMessage: InboundMessage = {
          id: messageId,
          channelType: ChannelType.WEB,
          channelId: wsMessage.payload.channelId ?? client.channelId,
          userId: wsMessage.payload.userId ?? client.userId,
          content: wsMessage.payload.content,
          timestamp: new Date(),
          metadata: {
            sessionId,
            connectionType: 'websocket',
            ...(wsMessage.payload.metadata as Record<string, unknown>),
          },
        }

        this.logger.info({ messageId, sessionId, contentLength: wsMessage.payload.content.length }, 'WebSocket message received')
        await this.dispatchToHandlers(inboundMessage)
      }
    } catch (err) {
      this.logger.error({ sessionId, err }, 'Error processing WebSocket message')
      const errMsg: WebSocketMessage = {
        type: 'error',
        payload: { error: 'Failed to process message' },
        timestamp: new Date().toISOString(),
      }
      socket.send(JSON.stringify(errMsg))
    }
  }

  // ===========================================================================
  // Private: SSE Helpers
  // ===========================================================================

  private sendSSEEvent(client: WebClient, eventType: SSEEventType, payload?: Record<string, unknown>): void {
    if (!client.sseResponse?.writable) return

    const event: SSEEvent = {
      type: eventType,
      sessionId: client.sessionId,
      payload,
      timestamp: new Date().toISOString(),
    }

    const data = `data: ${JSON.stringify(event)}\n\n`
    try {
      client.sseResponse.write(data)
    } catch (err) {
      this.logger.debug({ sessionId: client.sessionId, err }, 'Failed to write SSE event')
      this.clients.delete(client.sessionId)
    }
  }

  // ===========================================================================
  // Private: Rate Limiting
  // ===========================================================================

  private checkRateLimit(clientKey: string): boolean {
    if (!this.config?.rateLimit) return true

    const { maxRequests, windowMs } = this.config.rateLimit
    const now = Date.now()

    let counter = this.rateLimitCounters.get(clientKey)
    if (!counter || now - counter.windowStart > windowMs) {
      counter = { requests: 0, windowStart: now }
      this.rateLimitCounters.set(clientKey, counter)
    }

    counter.requests++
    return counter.requests <= maxRequests
  }

  // ===========================================================================
  // Private: Keepalive Timers
  // ===========================================================================

  private startKeepaliveTimers(): void {
    const sseInterval = this.options.sseKeepaliveMs ?? DEFAULT_SSE_KEEPALIVE_MS
    this.sseKeepaliveTimer = setInterval(() => {
      for (const client of this.clients.values()) {
        if (client.connectionType === 'sse' && client.sseResponse?.writable) {
          this.sendSSEEvent(client, 'ping', {})
        }
      }
    }, sseInterval)

    const wsInterval = this.options.wsPingIntervalMs ?? DEFAULT_WS_PING_INTERVAL_MS
    this.wsPingTimer = setInterval(() => {
      const pingMsg: WebSocketMessage = {
        type: 'ping',
        timestamp: new Date().toISOString(),
      }
      const pingData = JSON.stringify(pingMsg)

      for (const client of this.clients.values()) {
        if (client.connectionType === 'websocket' && client.websocket?.readyState === 1) {
          try {
            client.websocket.send(pingData)
          } catch (err) {
            this.logger.debug({ sessionId: client.sessionId, err }, 'Failed to send WS ping')
            this.clients.delete(client.sessionId)
          }
        }
      }
    }, wsInterval)
  }

  private stopKeepaliveTimers(): void {
    if (this.sseKeepaliveTimer) {
      clearInterval(this.sseKeepaliveTimer)
      this.sseKeepaliveTimer = null
    }
    if (this.wsPingTimer) {
      clearInterval(this.wsPingTimer)
      this.wsPingTimer = null
    }
  }

  // ===========================================================================
  // Private: Message Dispatch
  // ===========================================================================

  private async dispatchToHandlers(message: InboundMessage): Promise<void> {
    const handlers = [...this.messageHandlers]

    if (handlers.length === 0) {
      this.logger.warn({ messageId: message.id }, 'No message handlers registered')
      return
    }

    const results = await Promise.allSettled(
      handlers.map((handler) => handler(message))
    )

    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.error({ err: result.reason as unknown, messageId: message.id }, 'Message handler threw an error')
      }
    }
  }

  // ===========================================================================
  // Private: Options Parsing
  // ===========================================================================

  private parseOptions(config: ChannelConfig): WebChannelOptions {
    const opts = config.options ?? {}

    return {
      port: typeof opts['port'] === 'number' ? opts['port'] : DEFAULT_PORT,
      host: typeof opts['host'] === 'string' ? opts['host'] : DEFAULT_HOST,
      corsOrigins: opts['corsOrigins'] !== undefined
        ? opts['corsOrigins'] as string | string[] | boolean
        : true,
      authToken: typeof opts['authToken'] === 'string' ? opts['authToken'] : undefined,
      requireAuth: typeof opts['requireAuth'] === 'boolean' ? opts['requireAuth'] : false,
      maxMessageSize: typeof opts['maxMessageSize'] === 'number'
        ? opts['maxMessageSize']
        : DEFAULT_MAX_MESSAGE_SIZE,
      sseKeepaliveMs: typeof opts['sseKeepaliveMs'] === 'number'
        ? opts['sseKeepaliveMs']
        : DEFAULT_SSE_KEEPALIVE_MS,
      wsPingIntervalMs: typeof opts['wsPingIntervalMs'] === 'number'
        ? opts['wsPingIntervalMs']
        : DEFAULT_WS_PING_INTERVAL_MS,
      agentVersion: typeof opts['agentVersion'] === 'string'
        ? opts['agentVersion']
        : AGENT_VERSION,
    }
  }

  // ===========================================================================
  // Public Utility Methods
  // ===========================================================================

  /**
   * Get the number of currently connected clients
   */
  getConnectedClientCount(): number {
    return this.clients.size
  }

  /**
   * Get all connected client session IDs
   */
  getConnectedSessionIds(): string[] {
    return [...this.clients.keys()]
  }
}
