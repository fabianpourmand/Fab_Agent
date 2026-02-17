/**
 * Fab_agent Core Types
 *
 * Shared types, enums, and Zod schemas for the AI agent framework.
 */

import { z } from 'zod'

// =============================================================================
// ENUMS
// =============================================================================

/**
 * Supported communication channels
 */
export enum ChannelType {
  TELEGRAM = 'telegram',
  WEB = 'web',
  SLACK = 'slack',
  EMAIL = 'email',
  VOICE = 'voice',
  DISCORD = 'discord',
  WHATSAPP = 'whatsapp',
}

/**
 * Supported LLM providers
 */
export enum ProviderType {
  CLAUDE = 'claude',
  OPENAI = 'openai',
  GEMINI = 'gemini',
  OLLAMA = 'ollama',
  LOCAL = 'local',
}

/**
 * Message roles in a conversation
 */
export enum MessageRole {
  USER = 'user',
  ASSISTANT = 'assistant',
  SYSTEM = 'system',
  TOOL = 'tool',
}

/**
 * Current status of the agent
 */
export enum AgentStatus {
  IDLE = 'idle',
  THINKING = 'thinking',
  EXECUTING = 'executing',
  WAITING_APPROVAL = 'waiting_approval',
  ERROR = 'error',
}

/**
 * User approval levels for agent actions
 */
export enum ApprovalLevel {
  READ_ONLY = 'read_only',
  SUPERVISED = 'supervised',
  FULL_AUTONOMY = 'full_autonomy',
}

/**
 * Types of memory stored by the agent
 */
export enum MemoryType {
  CONVERSATION = 'conversation',
  SOLUTION = 'solution',
  DOCUMENT = 'document',
  FACT = 'fact',
  PREFERENCE = 'preference',
}

/**
 * Categories of tools available to the agent
 */
export enum ToolCategory {
  BUILTIN = 'builtin',
  SKILL = 'skill',
  MCP = 'mcp',
  CUSTOM = 'custom',
}

/**
 * Security classification levels
 */
export enum SecurityLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

// =============================================================================
// ZOD SCHEMAS FOR ENUMS
// =============================================================================

export const ChannelTypeSchema = z.nativeEnum(ChannelType)
export const ProviderTypeSchema = z.nativeEnum(ProviderType)
export const MessageRoleSchema = z.nativeEnum(MessageRole)
export const AgentStatusSchema = z.nativeEnum(AgentStatus)
export const ApprovalLevelSchema = z.nativeEnum(ApprovalLevel)
export const MemoryTypeSchema = z.nativeEnum(MemoryType)
export const ToolCategorySchema = z.nativeEnum(ToolCategory)
export const SecurityLevelSchema = z.nativeEnum(SecurityLevel)

// =============================================================================
// BRANDED TYPES (Type-safe string identifiers)
// =============================================================================

declare const __brand: unique symbol
type Brand<T, B> = T & { [__brand]: B }

export type UserId = Brand<string, 'UserId'>
export type SessionId = Brand<string, 'SessionId'>
export type MessageId = Brand<string, 'MessageId'>
export type AgentId = Brand<string, 'AgentId'>
export type ToolId = Brand<string, 'ToolId'>
export type MemoryId = Brand<string, 'MemoryId'>

/**
 * Unix timestamp in milliseconds
 */
export type Timestamp = number

// Brand constructors for runtime creation
export const UserId = (id: string): UserId => id as UserId
export const SessionId = (id: string): SessionId => id as SessionId
export const MessageId = (id: string): MessageId => id as MessageId
export const AgentId = (id: string): AgentId => id as AgentId
export const ToolId = (id: string): ToolId => id as ToolId
export const MemoryId = (id: string): MemoryId => id as MemoryId

// Zod schemas for branded types
export const UserIdSchema = z.string().min(1).transform(UserId)
export const SessionIdSchema = z.string().min(1).transform(SessionId)
export const MessageIdSchema = z.string().min(1).transform(MessageId)
export const AgentIdSchema = z.string().min(1).transform(AgentId)
export const ToolIdSchema = z.string().min(1).transform(ToolId)
export const MemoryIdSchema = z.string().min(1).transform(MemoryId)
export const TimestampSchema = z.number().int().positive()

// =============================================================================
// UTILITY TYPES
// =============================================================================

/**
 * Result type for operations that can fail
 */
export type Result<T, E = Error> =
  | { success: true; data: T }
  | { success: false; error: E }

/**
 * Async version of Result
 */
export type AsyncResult<T, E = Error> = Promise<Result<T, E>>

/**
 * Paginated response wrapper
 */
export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  limit: number
  hasMore: boolean
}

/**
 * Deep partial - makes all nested properties optional
 */
export type DeepPartial<T> = T extends object
  ? { [P in keyof T]?: DeepPartial<T[P]> }
  : T

/**
 * Nullable wrapper
 */
export type Nullable<T> = T | null

/**
 * Optional wrapper
 */
export type Optional<T> = T | undefined

/**
 * Makes specific keys required
 */
export type RequireKeys<T, K extends keyof T> = T & Required<Pick<T, K>>

/**
 * Makes specific keys optional
 */
export type OptionalKeys<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

// Result helpers
export const ok = <T>(data: T): Result<T, never> => ({ success: true, data })
export const err = <E>(error: E): Result<never, E> => ({ success: false, error })

// Zod schema for Result
export const ResultSchema = <T extends z.ZodType, E extends z.ZodType>(
  dataSchema: T,
  errorSchema: E
) =>
  z.discriminatedUnion('success', [
    z.object({ success: z.literal(true), data: dataSchema }),
    z.object({ success: z.literal(false), error: errorSchema }),
  ])

// Zod schema for Paginated
export const PaginatedSchema = <T extends z.ZodType>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive().max(1000),
    hasMore: z.boolean(),
  })

// =============================================================================
// METADATA
// =============================================================================

/**
 * Generic metadata container
 */
export type Metadata = Record<string, unknown>

export const MetadataSchema = z.record(z.string(), z.unknown())

// =============================================================================
// CORE ENTITIES
// =============================================================================

/**
 * Message in a conversation
 */
export interface Message {
  id: MessageId
  role: MessageRole
  content: string
  metadata: Metadata
  timestamp: Timestamp
  toolCallId?: string
  toolName?: string
}

export const MessageSchema = z.object({
  id: MessageIdSchema,
  role: MessageRoleSchema,
  content: z.string(),
  metadata: MetadataSchema,
  timestamp: TimestampSchema,
  toolCallId: z.string().optional(),
  toolName: z.string().optional(),
})

/**
 * User paired with the agent
 */
export interface User {
  id: UserId
  name: string
  pairedAt: Timestamp
  approvalLevel: ApprovalLevel
  channels: ChannelType[]
  metadata: Metadata
}

export const UserSchema = z.object({
  id: UserIdSchema,
  name: z.string().min(1).max(255),
  pairedAt: TimestampSchema,
  approvalLevel: ApprovalLevelSchema,
  channels: z.array(ChannelTypeSchema),
  metadata: MetadataSchema,
})

/**
 * Conversation session
 */
export interface Session {
  id: SessionId
  userId: UserId
  agentId: AgentId
  channel: ChannelType
  messages: Message[]
  createdAt: Timestamp
  lastActiveAt: Timestamp
  metadata: Metadata
}

export const SessionSchema = z.object({
  id: SessionIdSchema,
  userId: UserIdSchema,
  agentId: AgentIdSchema,
  channel: ChannelTypeSchema,
  messages: z.array(MessageSchema),
  createdAt: TimestampSchema,
  lastActiveAt: TimestampSchema,
  metadata: MetadataSchema,
})

/**
 * Memory entry stored by the agent
 */
export interface MemoryEntry {
  id: MemoryId
  type: MemoryType
  content: string
  embedding?: number[]
  tags: string[]
  createdAt: Timestamp
  updatedAt: Timestamp
  expiresAt?: Timestamp
  metadata: Metadata
}

export const MemoryEntrySchema = z.object({
  id: MemoryIdSchema,
  type: MemoryTypeSchema,
  content: z.string(),
  embedding: z.array(z.number()).optional(),
  tags: z.array(z.string()),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  expiresAt: TimestampSchema.optional(),
  metadata: MetadataSchema,
})

// =============================================================================
// CONFIGURATION TYPES
// =============================================================================

/**
 * LLM Provider configuration
 */
export interface ProviderConfig {
  type: ProviderType
  apiKey?: string
  baseUrl?: string
  model: string
  maxTokens?: number
  temperature?: number
  timeout?: number
  retryAttempts?: number
  enabled: boolean
}

export const ProviderConfigSchema = z.object({
  type: ProviderTypeSchema,
  apiKey: z.string().optional(),
  baseUrl: z.string().url().optional(),
  model: z.string().min(1),
  maxTokens: z.number().int().positive().max(1000000).optional(),
  temperature: z.number().min(0).max(2).optional(),
  timeout: z.number().int().positive().optional(),
  retryAttempts: z.number().int().nonnegative().max(10).optional(),
  enabled: z.boolean(),
})

/**
 * Channel configuration
 */
export interface ChannelConfig {
  type: ChannelType
  enabled: boolean
  apiKey?: string
  webhookUrl?: string
  webhookSecret?: string
  rateLimit?: {
    maxRequests: number
    windowMs: number
  }
  metadata: Metadata
}

export const ChannelConfigSchema = z.object({
  type: ChannelTypeSchema,
  enabled: z.boolean(),
  apiKey: z.string().optional(),
  webhookUrl: z.string().url().optional(),
  webhookSecret: z.string().optional(),
  rateLimit: z
    .object({
      maxRequests: z.number().int().positive(),
      windowMs: z.number().int().positive(),
    })
    .optional(),
  metadata: MetadataSchema,
})

/**
 * Memory system configuration
 */
export interface MemoryConfig {
  store: 'sqlite' | 'postgres' | 'redis' | 'memory'
  connectionString?: string
  maxEntries?: number
  ttlSeconds?: number
  embeddingProvider?: ProviderType
  embeddingModel?: string
  searchTopK?: number
}

export const MemoryConfigSchema = z.object({
  store: z.enum(['sqlite', 'postgres', 'redis', 'memory']),
  connectionString: z.string().optional(),
  maxEntries: z.number().int().positive().optional(),
  ttlSeconds: z.number().int().positive().optional(),
  embeddingProvider: ProviderTypeSchema.optional(),
  embeddingModel: z.string().optional(),
  searchTopK: z.number().int().positive().max(100).optional(),
})

/**
 * Security configuration
 */
export interface SecurityConfig {
  pairingRequired: boolean
  pairingCodeLength: number
  pairingCodeTtlSeconds: number
  approvalRequired: ApprovalLevel[]
  blockedPatterns: string[]
  allowedDomains: string[]
  secretsVault: 'env' | 'file' | 'vault' | 'aws-secrets'
  secretsPath?: string
  auditLog: boolean
  maxSessionDurationSeconds?: number
}

export const SecurityConfigSchema = z.object({
  pairingRequired: z.boolean(),
  pairingCodeLength: z.number().int().min(4).max(32),
  pairingCodeTtlSeconds: z.number().int().positive(),
  approvalRequired: z.array(ApprovalLevelSchema),
  blockedPatterns: z.array(z.string()),
  allowedDomains: z.array(z.string()),
  secretsVault: z.enum(['env', 'file', 'vault', 'aws-secrets']),
  secretsPath: z.string().optional(),
  auditLog: z.boolean(),
  maxSessionDurationSeconds: z.number().int().positive().optional(),
})

/**
 * Scheduling configuration for scheduled tasks
 */
export interface SchedulingConfig {
  enabled: boolean
  timezone: string
  maxConcurrentTasks: number
  taskTimeout: number
  retryPolicy: {
    maxRetries: number
    backoffMs: number
    backoffMultiplier: number
  }
}

export const SchedulingConfigSchema = z.object({
  enabled: z.boolean(),
  timezone: z.string(),
  maxConcurrentTasks: z.number().int().positive().max(100),
  taskTimeout: z.number().int().positive(),
  retryPolicy: z.object({
    maxRetries: z.number().int().nonnegative().max(10),
    backoffMs: z.number().int().positive(),
    backoffMultiplier: z.number().positive().max(10),
  }),
})

/**
 * Tool configuration
 */
export interface ToolConfig {
  id: ToolId
  name: string
  category: ToolCategory
  description: string
  enabled: boolean
  requiresApproval: boolean
  securityLevel: SecurityLevel
  mcpServer?: string
  metadata: Metadata
}

export const ToolConfigSchema = z.object({
  id: ToolIdSchema,
  name: z.string().min(1).max(255),
  category: ToolCategorySchema,
  description: z.string(),
  enabled: z.boolean(),
  requiresApproval: z.boolean(),
  securityLevel: SecurityLevelSchema,
  mcpServer: z.string().optional(),
  metadata: MetadataSchema,
})

/**
 * Main agent configuration
 */
export interface FabAgentConfig {
  agent: {
    id: AgentId
    name: string
    version: string
    description?: string
  }
  providers: ProviderConfig[]
  defaultProvider: ProviderType
  channels: ChannelConfig[]
  memory: MemoryConfig
  security: SecurityConfig
  scheduling: SchedulingConfig
  tools: ToolConfig[]
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error'
    pretty: boolean
    destination?: string
  }
}

export const FabAgentConfigSchema = z.object({
  agent: z.object({
    id: AgentIdSchema,
    name: z.string().min(1).max(255),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    description: z.string().optional(),
  }),
  providers: z.array(ProviderConfigSchema).min(1),
  defaultProvider: ProviderTypeSchema,
  channels: z.array(ChannelConfigSchema),
  memory: MemoryConfigSchema,
  security: SecurityConfigSchema,
  scheduling: SchedulingConfigSchema,
  tools: z.array(ToolConfigSchema),
  logging: z.object({
    level: z.enum(['debug', 'info', 'warn', 'error']),
    pretty: z.boolean(),
    destination: z.string().optional(),
  }),
})

// =============================================================================
// EVENT TYPES
// =============================================================================

/**
 * Base event structure
 */
export interface BaseEvent {
  id: string
  timestamp: Timestamp
  source: string
}

/**
 * Message received event
 */
export interface MessageReceivedEvent extends BaseEvent {
  type: 'message.received'
  payload: {
    userId: UserId
    sessionId: SessionId
    channel: ChannelType
    message: Message
  }
}

/**
 * Message sent event
 */
export interface MessageSentEvent extends BaseEvent {
  type: 'message.sent'
  payload: {
    userId: UserId
    sessionId: SessionId
    channel: ChannelType
    message: Message
  }
}

/**
 * Agent status changed event
 */
export interface AgentStatusChangedEvent extends BaseEvent {
  type: 'agent.status_changed'
  payload: {
    agentId: AgentId
    previousStatus: AgentStatus
    newStatus: AgentStatus
  }
}

/**
 * Tool execution event
 */
export interface ToolExecutedEvent extends BaseEvent {
  type: 'tool.executed'
  payload: {
    toolId: ToolId
    toolName: string
    input: unknown
    output: unknown
    durationMs: number
    success: boolean
    error?: string
  }
}

/**
 * Approval requested event
 */
export interface ApprovalRequestedEvent extends BaseEvent {
  type: 'approval.requested'
  payload: {
    userId: UserId
    action: string
    description: string
    securityLevel: SecurityLevel
    expiresAt: Timestamp
  }
}

/**
 * Union of all events
 */
export type AgentEvent =
  | MessageReceivedEvent
  | MessageSentEvent
  | AgentStatusChangedEvent
  | ToolExecutedEvent
  | ApprovalRequestedEvent

// =============================================================================
// API TYPES
// =============================================================================

/**
 * Standard API response wrapper
 */
export interface ApiResponse<T> {
  success: boolean
  data?: T
  error?: {
    code: string
    message: string
    details?: Record<string, unknown>
  }
  meta?: {
    requestId: string
    timestamp: Timestamp
    duration?: number
  }
}

export const ApiResponseSchema = <T extends z.ZodType>(dataSchema: T) =>
  z.object({
    success: z.boolean(),
    data: dataSchema.optional(),
    error: z
      .object({
        code: z.string(),
        message: z.string(),
        details: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
    meta: z
      .object({
        requestId: z.string(),
        timestamp: TimestampSchema,
        duration: z.number().optional(),
      })
      .optional(),
  })

// =============================================================================
// TYPE GUARDS
// =============================================================================

export const isUserId = (value: unknown): value is UserId =>
  typeof value === 'string' && value.length > 0

export const isSessionId = (value: unknown): value is SessionId =>
  typeof value === 'string' && value.length > 0

export const isMessageId = (value: unknown): value is MessageId =>
  typeof value === 'string' && value.length > 0

export const isAgentId = (value: unknown): value is AgentId =>
  typeof value === 'string' && value.length > 0

export const isResult = <T, E>(value: unknown): value is Result<T, E> =>
  typeof value === 'object' &&
  value !== null &&
  'success' in value &&
  typeof (value as Result<T, E>).success === 'boolean'

export const isOk = <T, E>(result: Result<T, E>): result is { success: true; data: T } =>
  result.success === true

export const isErr = <T, E>(result: Result<T, E>): result is { success: false; error: E } =>
  result.success === false

// =============================================================================
// CONSTANTS
// =============================================================================

export const DEFAULT_TIMEOUT_MS = 30000
export const DEFAULT_MAX_RETRIES = 3
export const DEFAULT_PAGE_SIZE = 20
export const MAX_PAGE_SIZE = 100
export const DEFAULT_PAIRING_CODE_LENGTH = 6
export const DEFAULT_PAIRING_TTL_SECONDS = 300
export const MAX_MESSAGE_LENGTH = 100000
export const MAX_CONTEXT_MESSAGES = 50

/**
 * Default configuration values
 */
export const DEFAULT_CONFIG: DeepPartial<FabAgentConfig> = {
  defaultProvider: ProviderType.CLAUDE,
  memory: {
    store: 'sqlite',
    maxEntries: 10000,
    ttlSeconds: 86400 * 30, // 30 days
    searchTopK: 10,
  },
  security: {
    pairingRequired: true,
    pairingCodeLength: DEFAULT_PAIRING_CODE_LENGTH,
    pairingCodeTtlSeconds: DEFAULT_PAIRING_TTL_SECONDS,
    approvalRequired: [ApprovalLevel.READ_ONLY, ApprovalLevel.SUPERVISED],
    blockedPatterns: [],
    allowedDomains: [],
    secretsVault: 'env',
    auditLog: true,
  },
  scheduling: {
    enabled: false,
    timezone: 'UTC',
    maxConcurrentTasks: 5,
    taskTimeout: 300000,
    retryPolicy: {
      maxRetries: 3,
      backoffMs: 1000,
      backoffMultiplier: 2,
    },
  },
  logging: {
    level: 'info',
    pretty: true,
  },
}
