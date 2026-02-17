/**
 * Web Channel Types
 *
 * Defines all types, interfaces, and Zod schemas specific to the web channel.
 * Includes WebClient session management, SSE events, WebSocket messages,
 * and REST API request/response schemas.
 *
 * @module channels/web/types
 */

import { z } from 'zod'

// =============================================================================
// WebClient Session
// =============================================================================

/**
 * Represents an active web client session
 */
export interface WebClient {
  /** Unique session identifier */
  sessionId: string
  /** User identifier (from auth or anonymous) */
  userId: string
  /** Optional user display name */
  userName?: string
  /** Channel ID for routing messages */
  channelId: string
  /** When the session was created */
  connectedAt: Date
  /** When the last activity occurred */
  lastActiveAt: Date
  /** Type of connection */
  connectionType: 'sse' | 'websocket' | 'rest'
  /** SSE response object for streaming (if connectionType is 'sse') */
  sseResponse?: {
    write: (data: string) => boolean
    end: () => void
    writable: boolean
  }
  /** WebSocket instance (if connectionType is 'websocket') */
  websocket?: {
    send: (data: string) => void
    close: () => void
    readyState: number
  }
  /** Rate limit tracking */
  rateLimit: {
    requests: number
    windowStart: number
  }
  /** Request metadata */
  metadata?: Record<string, unknown>
}

// =============================================================================
// Web Channel Options
// =============================================================================

/**
 * Configuration options for the web channel
 */
export interface WebChannelOptions {
  /** HTTP server port (default: 3000) */
  port?: number
  /** HTTP server host (default: '0.0.0.0') */
  host?: string
  /** Allowed CORS origins */
  corsOrigins?: string | string[] | boolean
  /** Bearer token for authentication (optional) */
  authToken?: string
  /** Whether to require authentication */
  requireAuth?: boolean
  /** Maximum message size in bytes */
  maxMessageSize?: number
  /** SSE keepalive interval in ms */
  sseKeepaliveMs?: number
  /** WebSocket ping interval in ms */
  wsPingIntervalMs?: number
  /** Agent version string for health endpoint */
  agentVersion?: string
}

// =============================================================================
// SSE Event Types
// =============================================================================

/**
 * SSE event types for streaming responses
 */
export type SSEEventType =
  | 'message'
  | 'typing'
  | 'error'
  | 'connected'
  | 'disconnected'
  | 'ping'
  | 'status'
  | 'done'

/**
 * SSE event payload sent to the client
 */
export interface SSEEvent {
  /** Event type */
  type: SSEEventType
  /** Session ID for tracking */
  sessionId: string
  /** Event payload */
  payload?: {
    content?: string
    messageId?: string
    userId?: string
    status?: string
    error?: string
    [key: string]: unknown
  }
  /** Event timestamp */
  timestamp: string
}

// =============================================================================
// WebSocket Message Types
// =============================================================================

/**
 * WebSocket message types
 */
export type WebSocketMessageType =
  | 'message'
  | 'ping'
  | 'pong'
  | 'status'
  | 'error'
  | 'connected'
  | 'typing'

/**
 * WebSocket message structure (JSON)
 */
export interface WebSocketMessage {
  /** Message type */
  type: WebSocketMessageType
  /** Message payload */
  payload?: {
    content?: string
    userId?: string
    channelId?: string
    messageId?: string
    status?: string
    error?: string
    uptime?: number
    version?: string
    [key: string]: unknown
  }
  /** Message timestamp */
  timestamp?: string
}

// =============================================================================
// REST API Schemas (Zod)
// =============================================================================

/**
 * POST /api/chat request body schema
 */
export const ChatRequestSchema = z.object({
  userId: z.string().min(1, 'userId is required'),
  content: z.string().min(1, 'content cannot be empty').max(10000, 'content too long'),
  channelId: z.string().optional(),
  userName: z.string().optional(),
  replyTo: z.string().optional(),
  threadId: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export type ChatRequest = z.infer<typeof ChatRequestSchema>

/**
 * POST /api/chat response body
 */
export const ChatResponseSchema = z.object({
  success: z.boolean(),
  messageId: z.string(),
  sessionId: z.string().optional(),
  content: z.string().optional(),
  error: z.string().optional(),
  timestamp: z.string(),
})

export type ChatResponse = z.infer<typeof ChatResponseSchema>

/**
 * GET /api/health response body
 */
export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  uptime: z.number(),
  version: z.string(),
  timestamp: z.string(),
})

export type HealthResponse = z.infer<typeof HealthResponseSchema>

/**
 * GET /api/status response body
 */
export const StatusResponseSchema = z.object({
  channel: z.object({
    name: z.string(),
    type: z.string(),
    active: z.boolean(),
    connectedClients: z.number(),
  }),
  server: z.object({
    uptime: z.number(),
    port: z.number(),
    host: z.string(),
  }),
  timestamp: z.string(),
})

export type StatusResponse = z.infer<typeof StatusResponseSchema>

/**
 * GET /api/memory/search query params schema
 */
export const MemorySearchQuerySchema = z.object({
  q: z.string().min(1, 'Search query q is required'),
  limit: z.coerce.number().int().positive().max(100).default(10).optional(),
  userId: z.string().optional(),
})

export type MemorySearchQuery = z.infer<typeof MemorySearchQuerySchema>

/**
 * GET /api/memory/search response body
 */
export const MemorySearchResponseSchema = z.object({
  success: z.boolean(),
  query: z.string(),
  results: z.array(z.object({
    id: z.string(),
    content: z.string(),
    score: z.number(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })),
  totalCount: z.number(),
  queryTimeMs: z.number(),
  timestamp: z.string(),
})

export type MemorySearchResponse = z.infer<typeof MemorySearchResponseSchema>

/**
 * SSE stream query params schema
 */
export const SSEStreamQuerySchema = z.object({
  userId: z.string().optional(),
  channelId: z.string().optional(),
})

export type SSEStreamQuery = z.infer<typeof SSEStreamQuerySchema>

/**
 * WebSocket inbound message from client
 */
export const WSInboundMessageSchema = z.object({
  type: z.enum(['message', 'ping', 'status']),
  payload: z.object({
    content: z.string().optional(),
    userId: z.string().optional(),
    channelId: z.string().optional(),
    messageId: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }).optional(),
  timestamp: z.string().optional(),
})

export type WSInboundMessage = z.infer<typeof WSInboundMessageSchema>

// =============================================================================
// Error Response
// =============================================================================

/**
 * Standard error response body
 */
export const ErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.string(),
  code: z.string().optional(),
  timestamp: z.string(),
})

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>
