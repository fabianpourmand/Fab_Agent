/**
 * Core Interfaces for Fab Agent
 *
 * This file defines all core interfaces, types, and Zod schemas for the agent system.
 * All interfaces are designed for extensibility and production use.
 */

import { z } from 'zod'

// =============================================================================
// ENUMS
// =============================================================================

export enum AgentStatus {
  IDLE = 'idle',
  PROCESSING = 'processing',
  WAITING_APPROVAL = 'waiting_approval',
  DELEGATING = 'delegating',
  ERROR = 'error',
  TERMINATED = 'terminated'
}

export enum ChannelType {
  TELEGRAM = 'telegram',
  WEB = 'web',
  SLACK = 'slack',
  EMAIL = 'email',
  VOICE = 'voice',
  CLI = 'cli',
  API = 'api'
}

export enum MemoryType {
  EPISODIC = 'episodic',
  SEMANTIC = 'semantic',
  PROCEDURAL = 'procedural',
  WORKING = 'working'
}

export enum ToolExecutionStatus {
  SUCCESS = 'success',
  FAILURE = 'failure',
  TIMEOUT = 'timeout',
  CANCELLED = 'cancelled',
  PENDING_APPROVAL = 'pending_approval'
}

export enum ApprovalLevel {
  NONE = 'none',
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

export enum ApprovalStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
  AUTO_APPROVED = 'auto_approved'
}

export enum HealthStatus {
  HEALTHY = 'healthy',
  DEGRADED = 'degraded',
  UNHEALTHY = 'unhealthy',
  UNKNOWN = 'unknown'
}

export enum ProviderCapability {
  COMPLETION = 'completion',
  STREAMING = 'streaming',
  FUNCTION_CALLING = 'function_calling',
  VISION = 'vision',
  EMBEDDINGS = 'embeddings',
  EXTENDED_THINKING = 'extended_thinking'
}

export enum JobStatus {
  SCHEDULED = 'scheduled',
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  PAUSED = 'paused'
}

export enum ThreatLevel {
  NONE = 'none',
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

// =============================================================================
// ZOD SCHEMAS - Provider Types
// =============================================================================

export const CompletionRequestSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(['system', 'user', 'assistant', 'tool']),
    content: z.string(),
    name: z.string().optional(),
    toolCallId: z.string().optional()
  })),
  model: z.string().optional(),
  maxTokens: z.number().int().positive().optional(),
  temperature: z.number().min(0).max(2).optional(),
  topP: z.number().min(0).max(1).optional(),
  stopSequences: z.array(z.string()).optional(),
  tools: z.array(z.object({
    name: z.string(),
    description: z.string(),
    inputSchema: z.record(z.string(), z.unknown())
  })).optional(),
  toolChoice: z.union([
    z.literal('auto'),
    z.literal('none'),
    z.literal('required'),
    z.object({ name: z.string() })
  ]).optional(),
  systemPrompt: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type CompletionRequest = z.infer<typeof CompletionRequestSchema>

export const CompletionResponseSchema = z.object({
  id: z.string(),
  model: z.string(),
  content: z.string(),
  toolCalls: z.array(z.object({
    id: z.string(),
    name: z.string(),
    arguments: z.record(z.string(), z.unknown())
  })).optional(),
  finishReason: z.enum(['stop', 'length', 'tool_calls', 'content_filter', 'error']),
  usage: z.object({
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
    cacheReadTokens: z.number().int().nonnegative().optional(),
    cacheWriteTokens: z.number().int().nonnegative().optional()
  }),
  latencyMs: z.number().nonnegative(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type CompletionResponse = z.infer<typeof CompletionResponseSchema>

export const StreamChunkSchema = z.object({
  id: z.string(),
  type: z.enum(['content', 'tool_call_start', 'tool_call_delta', 'tool_call_end', 'done', 'error']),
  content: z.string().optional(),
  toolCall: z.object({
    id: z.string().optional(),
    name: z.string().optional(),
    argumentsDelta: z.string().optional()
  }).optional(),
  error: z.string().optional(),
  usage: z.object({
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative()
  }).optional()
})

export type StreamChunk = z.infer<typeof StreamChunkSchema>

export const HealthCheckResultSchema = z.object({
  status: z.nativeEnum(HealthStatus),
  latencyMs: z.number().nonnegative(),
  message: z.string().optional(),
  lastChecked: z.date(),
  details: z.record(z.string(), z.unknown()).optional()
})

export type HealthCheckResult = z.infer<typeof HealthCheckResultSchema>

// =============================================================================
// ZOD SCHEMAS - Channel Types
// =============================================================================

export const ChannelConfigSchema = z.object({
  type: z.nativeEnum(ChannelType),
  enabled: z.boolean().default(true),
  credentials: z.record(z.string(), z.string()).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
  rateLimit: z.object({
    maxRequests: z.number().int().positive(),
    windowMs: z.number().int().positive()
  }).optional(),
  allowedUsers: z.array(z.string()).optional(),
  blockedUsers: z.array(z.string()).optional()
})

export type ChannelConfig = z.infer<typeof ChannelConfigSchema>

export const InboundMessageSchema = z.object({
  id: z.string(),
  channelType: z.nativeEnum(ChannelType),
  channelId: z.string(),
  userId: z.string(),
  userName: z.string().optional(),
  content: z.string(),
  attachments: z.array(z.object({
    type: z.string(),
    url: z.string().url().optional(),
    data: z.string().optional(),
    mimeType: z.string().optional(),
    filename: z.string().optional()
  })).optional(),
  replyTo: z.string().optional(),
  threadId: z.string().optional(),
  timestamp: z.date(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type InboundMessage = z.infer<typeof InboundMessageSchema>

export const OutboundMessageSchema = z.object({
  channelType: z.nativeEnum(ChannelType),
  channelId: z.string(),
  userId: z.string().optional(),
  content: z.string(),
  attachments: z.array(z.object({
    type: z.string(),
    url: z.string().url().optional(),
    data: z.string().optional(),
    mimeType: z.string().optional(),
    filename: z.string().optional()
  })).optional(),
  replyTo: z.string().optional(),
  threadId: z.string().optional(),
  formatting: z.object({
    markdown: z.boolean().optional(),
    html: z.boolean().optional()
  }).optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type OutboundMessage = z.infer<typeof OutboundMessageSchema>

export type MessageHandler = (message: InboundMessage) => Promise<void>

// =============================================================================
// ZOD SCHEMAS - Memory Types
// =============================================================================

export const MemoryEntrySchema = z.object({
  id: z.string(),
  type: z.nativeEnum(MemoryType),
  content: z.string(),
  embedding: z.array(z.number()).optional(),
  metadata: z.object({
    source: z.string().optional(),
    timestamp: z.date(),
    importance: z.number().min(0).max(1).optional(),
    tags: z.array(z.string()).optional(),
    associations: z.array(z.string()).optional(),
    expiresAt: z.date().optional()
  }),
  workspaceId: z.string().optional(),
  userId: z.string().optional()
})

export type MemoryEntry = z.infer<typeof MemoryEntrySchema>

export const SearchQuerySchema = z.object({
  query: z.string(),
  types: z.array(z.nativeEnum(MemoryType)).optional(),
  limit: z.number().int().positive().default(10),
  threshold: z.number().min(0).max(1).optional(),
  filters: z.object({
    workspaceId: z.string().optional(),
    userId: z.string().optional(),
    tags: z.array(z.string()).optional(),
    dateRange: z.object({
      start: z.date().optional(),
      end: z.date().optional()
    }).optional()
  }).optional(),
  includeMetadata: z.boolean().default(true)
})

export type SearchQuery = z.infer<typeof SearchQuerySchema>

export const SearchResultSchema = z.object({
  entries: z.array(z.object({
    entry: MemoryEntrySchema,
    score: z.number().min(0).max(1),
    highlights: z.array(z.string()).optional()
  })),
  totalCount: z.number().int().nonnegative(),
  queryTimeMs: z.number().nonnegative()
})

export type SearchResult = z.infer<typeof SearchResultSchema>

export const CompactionResultSchema = z.object({
  entriesProcessed: z.number().int().nonnegative(),
  entriesRemoved: z.number().int().nonnegative(),
  entriesMerged: z.number().int().nonnegative(),
  spaceReclaimed: z.number().nonnegative(),
  durationMs: z.number().nonnegative()
})

export type CompactionResult = z.infer<typeof CompactionResultSchema>

// =============================================================================
// ZOD SCHEMAS - Tool Types
// =============================================================================

export const ToolSchemaSchema = z.object({
  type: z.literal('object'),
  properties: z.record(z.string(), z.object({
    type: z.string(),
    description: z.string().optional(),
    enum: z.array(z.string()).optional(),
    items: z.unknown().optional(),
    required: z.boolean().optional(),
    default: z.unknown().optional()
  })),
  required: z.array(z.string()).optional(),
  additionalProperties: z.boolean().optional()
})

export type ToolSchema = z.infer<typeof ToolSchemaSchema>

export const ExecutionContextSchema = z.object({
  agentId: z.string(),
  workspaceId: z.string().optional(),
  userId: z.string().optional(),
  conversationId: z.string().optional(),
  parentToolCallId: z.string().optional(),
  timeout: z.number().int().positive().optional(),
  approvalLevel: z.nativeEnum(ApprovalLevel).optional(),
  dryRun: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type ExecutionContext = z.infer<typeof ExecutionContextSchema>

export const ToolResultSchema = z.object({
  status: z.nativeEnum(ToolExecutionStatus),
  output: z.unknown().optional(),
  error: z.string().optional(),
  durationMs: z.number().nonnegative(),
  sideEffects: z.array(z.object({
    type: z.string(),
    description: z.string(),
    reversible: z.boolean()
  })).optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type ToolResult = z.infer<typeof ToolResultSchema>

export const ValidationResultSchema = z.object({
  valid: z.boolean(),
  errors: z.array(z.object({
    path: z.string(),
    message: z.string(),
    code: z.string().optional()
  })).optional(),
  warnings: z.array(z.object({
    path: z.string(),
    message: z.string()
  })).optional()
})

export type ValidationResult = z.infer<typeof ValidationResultSchema>

// =============================================================================
// ZOD SCHEMAS - Security Types
// =============================================================================

export const InjectionScanResultSchema = z.object({
  safe: z.boolean(),
  threatLevel: z.nativeEnum(ThreatLevel),
  detectedPatterns: z.array(z.object({
    pattern: z.string(),
    location: z.string(),
    severity: z.nativeEnum(ThreatLevel),
    description: z.string()
  })),
  sanitizedContent: z.string().optional(),
  recommendations: z.array(z.string()).optional()
})

export type InjectionScanResult = z.infer<typeof InjectionScanResultSchema>

export const LeakScanResultSchema = z.object({
  safe: z.boolean(),
  leaksDetected: z.array(z.object({
    type: z.string(),
    pattern: z.string(),
    location: z.string(),
    severity: z.nativeEnum(ThreatLevel),
    redactedValue: z.string()
  })),
  redactedContent: z.string().optional()
})

export type LeakScanResult = z.infer<typeof LeakScanResultSchema>

export const PendingActionSchema = z.object({
  id: z.string(),
  type: z.string(),
  description: z.string(),
  requiredLevel: z.nativeEnum(ApprovalLevel),
  requestedBy: z.string(),
  requestedAt: z.date(),
  expiresAt: z.date(),
  context: z.record(z.string(), z.unknown()).optional(),
  risks: z.array(z.object({
    description: z.string(),
    severity: z.nativeEnum(ThreatLevel)
  })).optional()
})

export type PendingAction = z.infer<typeof PendingActionSchema>

export const ApprovalResultSchema = z.object({
  actionId: z.string(),
  status: z.nativeEnum(ApprovalStatus),
  approvedBy: z.string().optional(),
  approvedAt: z.date().optional(),
  reason: z.string().optional(),
  conditions: z.array(z.string()).optional()
})

export type ApprovalResult = z.infer<typeof ApprovalResultSchema>

export const EncryptedDataSchema = z.object({
  ciphertext: z.string(),
  iv: z.string(),
  algorithm: z.string(),
  keyId: z.string(),
  createdAt: z.date()
})

export type EncryptedData = z.infer<typeof EncryptedDataSchema>

// =============================================================================
// ZOD SCHEMAS - Agent Types
// =============================================================================

export const AgentResponseSchema = z.object({
  agentId: z.string(),
  content: z.string(),
  toolCalls: z.array(z.object({
    id: z.string(),
    name: z.string(),
    arguments: z.record(z.string(), z.unknown()),
    result: ToolResultSchema.optional()
  })).optional(),
  metadata: z.object({
    tokensUsed: z.number().int().nonnegative(),
    durationMs: z.number().nonnegative(),
    model: z.string()
  }),
  followUp: z.object({
    required: z.boolean(),
    prompt: z.string().optional()
  }).optional()
})

export type AgentResponse = z.infer<typeof AgentResponseSchema>

export const TaskDefinitionSchema = z.object({
  id: z.string(),
  type: z.string(),
  description: z.string(),
  input: z.record(z.string(), z.unknown()),
  priority: z.number().int().min(0).max(10).default(5),
  timeout: z.number().int().positive().optional(),
  retries: z.number().int().nonnegative().default(0),
  dependencies: z.array(z.string()).optional(),
  delegatedFrom: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type TaskDefinition = z.infer<typeof TaskDefinitionSchema>

export const TaskResultSchema = z.object({
  taskId: z.string(),
  status: z.enum(['completed', 'failed', 'cancelled', 'delegated']),
  output: z.unknown().optional(),
  error: z.string().optional(),
  durationMs: z.number().nonnegative(),
  delegatedTo: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type TaskResult = z.infer<typeof TaskResultSchema>

// =============================================================================
// ZOD SCHEMAS - Scheduler Types
// =============================================================================

export const ScheduledJobSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  schedule: z.union([
    z.string(), // cron expression
    z.object({
      interval: z.number().int().positive(),
      unit: z.enum(['seconds', 'minutes', 'hours', 'days'])
    }),
    z.object({
      at: z.date()
    })
  ]),
  task: TaskDefinitionSchema,
  status: z.nativeEnum(JobStatus),
  lastRun: z.date().optional(),
  nextRun: z.date().optional(),
  runCount: z.number().int().nonnegative().default(0),
  failureCount: z.number().int().nonnegative().default(0),
  maxRetries: z.number().int().nonnegative().default(3),
  enabled: z.boolean().default(true),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type ScheduledJob = z.infer<typeof ScheduledJobSchema>

// =============================================================================
// ZOD SCHEMAS - Workspace Types
// =============================================================================

export const IdentitySchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['user', 'agent', 'system']),
  email: z.string().email().optional(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
  metadata: z.record(z.string(), z.unknown()).optional(),
  createdAt: z.date(),
  lastActiveAt: z.date().optional()
})

export type Identity = z.infer<typeof IdentitySchema>

export const WorkspaceConfigSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  owner: z.string(),
  members: z.array(z.object({
    identityId: z.string(),
    role: z.enum(['owner', 'admin', 'member', 'viewer']),
    joinedAt: z.date()
  })),
  settings: z.object({
    defaultProvider: z.string().optional(),
    memoryRetentionDays: z.number().int().positive().optional(),
    approvalRequired: z.boolean().default(false),
    allowedTools: z.array(z.string()).optional(),
    blockedTools: z.array(z.string()).optional()
  }).optional(),
  createdAt: z.date(),
  updatedAt: z.date()
})

export type WorkspaceConfig = z.infer<typeof WorkspaceConfigSchema>

// =============================================================================
// CORE INTERFACES
// =============================================================================

/**
 * LLM Provider Interface
 * Abstracts different LLM backends (Anthropic, OpenAI, local models, etc.)
 */
export interface IProvider {
  /** Unique provider identifier */
  readonly name: string

  /** Priority for fallback ordering (lower = higher priority) */
  readonly priority: number

  /** Default model for this provider */
  readonly model: string

  /** Supported capabilities */
  readonly capabilities: ProviderCapability[]

  /**
   * Generate a completion
   */
  complete(request: CompletionRequest): Promise<CompletionResponse>

  /**
   * Stream a completion
   */
  stream(request: CompletionRequest): AsyncIterable<StreamChunk>

  /**
   * Check provider health
   */
  healthCheck(): Promise<HealthCheckResult>

  /**
   * Count tokens for a given text
   */
  countTokens(text: string): Promise<number>

  /**
   * Generate embeddings for text
   */
  embed?(texts: string[]): Promise<number[][]>
}

/**
 * Communication Channel Interface
 * Handles different input/output channels (Telegram, Slack, Web, etc.)
 */
export interface IChannel {
  /** Unique channel identifier */
  readonly name: string

  /** Channel type */
  readonly type: ChannelType

  /** Whether the channel is currently active */
  readonly isActive: boolean

  /**
   * Initialize the channel with configuration
   */
  initialize(config: ChannelConfig): Promise<void>

  /**
   * Start listening for messages
   */
  start(): Promise<void>

  /**
   * Stop the channel
   */
  stop(): Promise<void>

  /**
   * Send a message through the channel
   */
  send(message: OutboundMessage): Promise<void>

  /**
   * Register a message handler
   */
  onMessage(handler: MessageHandler): void

  /**
   * Remove a message handler
   */
  offMessage(handler: MessageHandler): void
}

/**
 * Memory Backend Interface
 * Handles persistent storage and retrieval of agent memory
 */
export interface IMemory {
  /** Memory store identifier */
  readonly name: string

  /**
   * Store a memory entry
   */
  store(entry: Omit<MemoryEntry, 'id'>): Promise<MemoryEntry>

  /**
   * Search memories using semantic search
   */
  search(query: SearchQuery): Promise<SearchResult>

  /**
   * Search using hybrid approach (semantic + keyword)
   */
  searchHybrid(query: SearchQuery): Promise<SearchResult>

  /**
   * Delete a memory entry
   */
  delete(id: string): Promise<boolean>

  /**
   * Delete multiple entries
   */
  deleteMany(ids: string[]): Promise<number>

  /**
   * Compact and optimize memory storage
   */
  compact(options?: { olderThan?: Date; types?: MemoryType[] }): Promise<CompactionResult>

  /**
   * Get a specific entry by ID
   */
  get(id: string): Promise<MemoryEntry | null>

  /**
   * Update an existing entry
   */
  update(id: string, entry: Partial<MemoryEntry>): Promise<MemoryEntry>
}

/**
 * Tool/Skill Interface
 * Defines executable capabilities for the agent
 */
export interface ITool {
  /** Unique tool identifier */
  readonly name: string

  /** Human-readable description */
  readonly description: string

  /** JSON Schema for tool parameters */
  readonly schema: ToolSchema

  /** Required approval level */
  readonly approvalLevel: ApprovalLevel

  /** Tool categories/tags */
  readonly tags: string[]

  /**
   * Execute the tool with given parameters
   */
  execute(params: Record<string, unknown>, context: ExecutionContext): Promise<ToolResult>

  /**
   * Validate parameters before execution
   */
  validate(params: Record<string, unknown>): ValidationResult

  /**
   * Check if tool is available in current context
   */
  isAvailable?(context: ExecutionContext): Promise<boolean>
}

/**
 * Security Layer Interface
 * Handles security concerns: pairing, injection detection, secret leaks, approvals
 */
export interface ISecurity {
  /**
   * Validate a pairing code for channel authentication
   */
  validatePairingCode(code: string, channelType: ChannelType): Promise<{
    valid: boolean
    userId?: string
    expiresAt?: Date
  }>

  /**
   * Generate a new pairing code
   */
  generatePairingCode(userId: string, channelType: ChannelType): Promise<{
    code: string
    expiresAt: Date
  }>

  /**
   * Scan content for prompt injection attempts
   */
  scanForInjection(content: string): Promise<InjectionScanResult>

  /**
   * Scan content for potential secret leaks
   */
  scanForSecretLeaks(content: string): Promise<LeakScanResult>

  /**
   * Request approval for a sensitive action
   */
  requestApproval(action: Omit<PendingAction, 'id' | 'requestedAt' | 'expiresAt'>): Promise<PendingAction>

  /**
   * Process an approval decision
   */
  processApproval(actionId: string, approved: boolean, approver: string, reason?: string): Promise<ApprovalResult>

  /**
   * Get pending approvals
   */
  getPendingApprovals(userId?: string): Promise<PendingAction[]>

  /**
   * Encrypt sensitive data
   */
  encrypt(data: string, keyId?: string): Promise<EncryptedData>

  /**
   * Decrypt encrypted data
   */
  decrypt(encrypted: EncryptedData): Promise<string>
}

/**
 * Agent Orchestration Interface
 * Manages agent lifecycle and task delegation
 */
export interface IAgent {
  /** Unique agent identifier */
  readonly id: string

  /** Human-readable agent name */
  readonly name: string

  /** Current agent status */
  readonly status: AgentStatus

  /** Parent agent ID (if subordinate) */
  readonly parentId?: string

  /**
   * Process an inbound message
   */
  process(message: InboundMessage): Promise<AgentResponse>

  /**
   * Spawn a subordinate agent for a specific task
   */
  spawnSubordinate(config: {
    name: string
    systemPrompt: string
    tools?: string[]
    model?: string
  }): Promise<IAgent>

  /**
   * Delegate a task to another agent
   */
  delegateTask(task: TaskDefinition, targetAgentId: string): Promise<TaskResult>

  /**
   * Terminate the agent
   */
  terminate(): Promise<void>

  /**
   * Get agent metrics
   */
  getMetrics(): Promise<{
    messagesProcessed: number
    tokensUsed: number
    toolsExecuted: number
    avgResponseTimeMs: number
  }>
}

/**
 * Scheduler Interface
 * Handles scheduled and recurring tasks
 */
export interface IScheduler {
  /**
   * Schedule a new job
   */
  schedule(job: Omit<ScheduledJob, 'id' | 'status' | 'runCount' | 'failureCount'>): Promise<ScheduledJob>

  /**
   * Cancel a scheduled job
   */
  cancel(jobId: string): Promise<boolean>

  /**
   * List all jobs
   */
  listJobs(filters?: {
    status?: JobStatus[]
    enabled?: boolean
  }): Promise<ScheduledJob[]>

  /**
   * Get a specific job
   */
  getJob(jobId: string): Promise<ScheduledJob | null>

  /**
   * Trigger a job immediately
   */
  trigger(jobId: string): Promise<TaskResult>

  /**
   * Pause a job
   */
  pause(jobId: string): Promise<ScheduledJob>

  /**
   * Resume a paused job
   */
  resume(jobId: string): Promise<ScheduledJob>

  /**
   * Update job configuration
   */
  update(jobId: string, updates: Partial<ScheduledJob>): Promise<ScheduledJob>
}

/**
 * Workspace Interface
 * Handles project isolation and workspace management
 */
export interface IWorkspace {
  /** Workspace configuration */
  readonly config: WorkspaceConfig

  /**
   * Load a workspace by ID
   */
  load(workspaceId: string): Promise<void>

  /**
   * Get the memory instance for this workspace
   */
  getMemory(): IMemory

  /**
   * Get the identity associated with this workspace session
   */
  getIdentity(): Identity

  /**
   * Get available tools for this workspace
   */
  getAvailableTools(): Promise<ITool[]>

  /**
   * Check if an action is allowed in this workspace
   */
  isActionAllowed(action: string, identityId: string): Promise<boolean>

  /**
   * Update workspace settings
   */
  updateSettings(settings: Partial<WorkspaceConfig['settings']>): Promise<void>

  /**
   * Add a member to the workspace
   */
  addMember(identityId: string, role: 'admin' | 'member' | 'viewer'): Promise<void>

  /**
   * Remove a member from the workspace
   */
  removeMember(identityId: string): Promise<void>
}

// =============================================================================
// FACTORY & REGISTRY INTERFACES
// =============================================================================

/**
 * Provider Factory Interface
 * Creates and manages LLM provider instances
 */
export interface IProviderFactory {
  /**
   * Create a provider instance
   */
  create(name: string, config: Record<string, unknown>): Promise<IProvider>

  /**
   * Get a registered provider by name
   */
  get(name: string): IProvider | undefined

  /**
   * List all available providers
   */
  list(): IProvider[]

  /**
   * Get the best available provider based on health and priority
   */
  getBest(capabilities?: ProviderCapability[]): Promise<IProvider | undefined>

  /**
   * Register a provider
   */
  register(provider: IProvider): void

  /**
   * Unregister a provider
   */
  unregister(name: string): boolean
}

/**
 * Tool Registry Interface
 * Manages available tools/skills
 */
export interface IToolRegistry {
  /**
   * Register a tool
   */
  register(tool: ITool): void

  /**
   * Unregister a tool
   */
  unregister(name: string): boolean

  /**
   * Get a tool by name
   */
  get(name: string): ITool | undefined

  /**
   * List all registered tools
   */
  list(filters?: {
    tags?: string[]
    approvalLevel?: ApprovalLevel
  }): ITool[]

  /**
   * Get tools available for a given context
   */
  getAvailable(context: ExecutionContext): Promise<ITool[]>

  /**
   * Get tool definitions for LLM function calling
   */
  getToolDefinitions(toolNames?: string[]): Array<{
    name: string
    description: string
    inputSchema: Record<string, unknown>
  }>
}

/**
 * Channel Registry Interface
 * Manages communication channels
 */
export interface IChannelRegistry {
  /**
   * Register a channel
   */
  register(channel: IChannel): void

  /**
   * Unregister a channel
   */
  unregister(name: string): boolean

  /**
   * Get a channel by name
   */
  get(name: string): IChannel | undefined

  /**
   * Get a channel by type
   */
  getByType(type: ChannelType): IChannel | undefined

  /**
   * List all registered channels
   */
  list(): IChannel[]

  /**
   * Start all channels
   */
  startAll(): Promise<void>

  /**
   * Stop all channels
   */
  stopAll(): Promise<void>
}

/**
 * Message Bus Interface
 * Handles internal event/message routing
 */
export interface IMessageBus {
  /**
   * Publish a message to a topic
   */
  publish<T>(topic: string, message: T): Promise<void>

  /**
   * Subscribe to a topic
   */
  subscribe<T>(topic: string, handler: (message: T) => Promise<void>): () => void

  /**
   * Unsubscribe from a topic
   */
  unsubscribe(topic: string, handler: (message: unknown) => Promise<void>): void

  /**
   * Request-response pattern
   */
  request<TReq, TRes>(topic: string, request: TReq, timeout?: number): Promise<TRes>

  /**
   * Register a request handler
   */
  handle<TReq, TRes>(topic: string, handler: (request: TReq) => Promise<TRes>): () => void
}

// =============================================================================
// UTILITY TYPES
// =============================================================================

/**
 * Deep partial type for nested objects
 */
export type DeepPartial<T> = T extends object ? {
  [P in keyof T]?: DeepPartial<T[P]>
} : T

/**
 * Result type for operations that can fail
 */
export type Result<T, E = Error> =
  | { success: true; data: T }
  | { success: false; error: E }

/**
 * Async result type
 */
export type AsyncResult<T, E = Error> = Promise<Result<T, E>>

/**
 * Event emitter interface
 */
export interface IEventEmitter<TEvents extends Record<string, unknown>> {
  on<K extends keyof TEvents>(event: K, handler: (data: TEvents[K]) => void): void
  off<K extends keyof TEvents>(event: K, handler: (data: TEvents[K]) => void): void
  emit<K extends keyof TEvents>(event: K, data: TEvents[K]): void
  once<K extends keyof TEvents>(event: K, handler: (data: TEvents[K]) => void): void
}

/**
 * Disposable resource interface
 */
export interface IDisposable {
  dispose(): Promise<void>
}

/**
 * Lifecycle interface for components
 */
export interface ILifecycle {
  initialize(): Promise<void>
  start(): Promise<void>
  stop(): Promise<void>
  healthCheck(): Promise<HealthCheckResult>
}
