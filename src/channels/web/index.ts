/**
 * Web Channel - Public API
 *
 * Re-exports the WebChannel class and all web-specific types.
 *
 * @module channels/web
 */

export { WebChannel } from './web.channel.js'

export type {
  WebClient,
  WebChannelOptions,
  SSEEvent,
  SSEEventType,
  WebSocketMessage,
  WebSocketMessageType,
  ChatRequest,
  ChatResponse,
  HealthResponse,
  StatusResponse,
  MemorySearchQuery,
  MemorySearchResponse,
  SSEStreamQuery,
  WSInboundMessage,
  ErrorResponse,
} from './types.js'

export {
  ChatRequestSchema,
  ChatResponseSchema,
  HealthResponseSchema,
  StatusResponseSchema,
  MemorySearchQuerySchema,
  MemorySearchResponseSchema,
  SSEStreamQuerySchema,
  WSInboundMessageSchema,
  ErrorResponseSchema,
} from './types.js'
