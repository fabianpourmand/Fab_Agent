import 'reflect-metadata'
import { EventEmitter } from 'node:events'
import { singleton, container } from 'tsyringe'
import { z } from 'zod'

// ============================================================================
// Event Type Definitions
// ============================================================================

export const EventTypes = {
  // Message events
  MESSAGE_INCOMING: 'message.incoming',
  MESSAGE_OUTGOING: 'message.outgoing',

  // Agent events
  AGENT_THINKING: 'agent.thinking',
  AGENT_RESPONSE: 'agent.response',

  // Tool events
  TOOL_EXECUTING: 'tool.executing',
  TOOL_COMPLETED: 'tool.completed',
  TOOL_ERROR: 'tool.error',

  // Memory events
  MEMORY_STORED: 'memory.stored',
  MEMORY_RETRIEVED: 'memory.retrieved',

  // Security events
  SECURITY_ALERT: 'security.alert',
  SECURITY_APPROVAL_REQUIRED: 'security.approval.required',
  SECURITY_APPROVAL_GRANTED: 'security.approval.granted',
  SECURITY_APPROVAL_DENIED: 'security.approval.denied',

  // Scheduler events
  SCHEDULER_JOB_TRIGGERED: 'scheduler.job.triggered',

  // System events
  SYSTEM_ERROR: 'system.error',
  SYSTEM_SHUTDOWN: 'system.shutdown',
} as const

export type EventType = (typeof EventTypes)[keyof typeof EventTypes]

// ============================================================================
// Zod Schemas for Event Payloads
// ============================================================================

// Message payload schemas
export const MessageIncomingPayloadSchema = z.object({
  messageId: z.string(),
  channelId: z.string(),
  channelType: z.enum(['telegram', 'web', 'slack', 'email', 'voice']),
  userId: z.string(),
  content: z.string(),
  attachments: z.array(z.object({
    type: z.string(),
    url: z.string(),
    mimeType: z.string().optional(),
  })).optional(),
  replyTo: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export const MessageOutgoingPayloadSchema = z.object({
  messageId: z.string(),
  channelId: z.string(),
  channelType: z.enum(['telegram', 'web', 'slack', 'email', 'voice']),
  userId: z.string(),
  content: z.string(),
  attachments: z.array(z.object({
    type: z.string(),
    url: z.string(),
    mimeType: z.string().optional(),
  })).optional(),
  replyTo: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

// Agent payload schemas
export const AgentThinkingPayloadSchema = z.object({
  agentId: z.string(),
  conversationId: z.string(),
  messageId: z.string(),
  phase: z.enum(['analyzing', 'planning', 'executing', 'reflecting']),
  progress: z.number().min(0).max(100).optional(),
})

export const AgentResponsePayloadSchema = z.object({
  agentId: z.string(),
  conversationId: z.string(),
  messageId: z.string(),
  response: z.string(),
  toolsUsed: z.array(z.string()).optional(),
  tokensUsed: z.object({
    input: z.number(),
    output: z.number(),
  }).optional(),
  duration: z.number().optional(),
})

// Tool payload schemas
export const ToolExecutingPayloadSchema = z.object({
  toolId: z.string(),
  toolName: z.string(),
  executionId: z.string(),
  agentId: z.string(),
  parameters: z.record(z.string(), z.unknown()),
  requiresApproval: z.boolean().optional(),
})

export const ToolCompletedPayloadSchema = z.object({
  toolId: z.string(),
  toolName: z.string(),
  executionId: z.string(),
  agentId: z.string(),
  result: z.unknown(),
  duration: z.number(),
  success: z.boolean(),
})

export const ToolErrorPayloadSchema = z.object({
  toolId: z.string(),
  toolName: z.string(),
  executionId: z.string(),
  agentId: z.string(),
  error: z.object({
    code: z.string(),
    message: z.string(),
    stack: z.string().optional(),
  }),
  recoverable: z.boolean(),
})

// Memory payload schemas
export const MemoryStoredPayloadSchema = z.object({
  memoryId: z.string(),
  memoryType: z.enum(['episodic', 'semantic', 'procedural', 'working']),
  userId: z.string(),
  content: z.string(),
  embedding: z.array(z.number()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export const MemoryRetrievedPayloadSchema = z.object({
  queryId: z.string(),
  userId: z.string(),
  query: z.string(),
  results: z.array(z.object({
    memoryId: z.string(),
    memoryType: z.string(),
    content: z.string(),
    score: z.number(),
  })),
  duration: z.number(),
})

// Security payload schemas
export const SecurityAlertPayloadSchema = z.object({
  alertId: z.string(),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  type: z.enum(['injection', 'leak', 'unauthorized', 'anomaly', 'rate_limit']),
  message: z.string(),
  userId: z.string().optional(),
  channelId: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
})

export const SecurityApprovalRequiredPayloadSchema = z.object({
  approvalId: z.string(),
  toolName: z.string(),
  toolId: z.string(),
  agentId: z.string(),
  userId: z.string(),
  action: z.string(),
  reason: z.string(),
  parameters: z.record(z.string(), z.unknown()),
  expiresAt: z.number(),
})

export const SecurityApprovalGrantedPayloadSchema = z.object({
  approvalId: z.string(),
  toolName: z.string(),
  toolId: z.string(),
  approvedBy: z.string(),
  approvedAt: z.number(),
})

export const SecurityApprovalDeniedPayloadSchema = z.object({
  approvalId: z.string(),
  toolName: z.string(),
  toolId: z.string(),
  deniedBy: z.string(),
  deniedAt: z.number(),
  reason: z.string().optional(),
})

// Scheduler payload schemas
export const SchedulerJobTriggeredPayloadSchema = z.object({
  jobId: z.string(),
  jobName: z.string(),
  scheduledAt: z.number(),
  triggeredAt: z.number(),
  payload: z.record(z.string(), z.unknown()).optional(),
})

// System payload schemas
export const SystemErrorPayloadSchema = z.object({
  errorId: z.string(),
  code: z.string(),
  message: z.string(),
  stack: z.string().optional(),
  component: z.string(),
  fatal: z.boolean(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export const SystemShutdownPayloadSchema = z.object({
  reason: z.enum(['graceful', 'error', 'signal', 'maintenance']),
  initiatedBy: z.string(),
  message: z.string().optional(),
})

// ============================================================================
// Type Inference from Schemas
// ============================================================================

export type MessageIncomingPayload = z.infer<typeof MessageIncomingPayloadSchema>
export type MessageOutgoingPayload = z.infer<typeof MessageOutgoingPayloadSchema>
export type AgentThinkingPayload = z.infer<typeof AgentThinkingPayloadSchema>
export type AgentResponsePayload = z.infer<typeof AgentResponsePayloadSchema>
export type ToolExecutingPayload = z.infer<typeof ToolExecutingPayloadSchema>
export type ToolCompletedPayload = z.infer<typeof ToolCompletedPayloadSchema>
export type ToolErrorPayload = z.infer<typeof ToolErrorPayloadSchema>
export type MemoryStoredPayload = z.infer<typeof MemoryStoredPayloadSchema>
export type MemoryRetrievedPayload = z.infer<typeof MemoryRetrievedPayloadSchema>
export type SecurityAlertPayload = z.infer<typeof SecurityAlertPayloadSchema>
export type SecurityApprovalRequiredPayload = z.infer<typeof SecurityApprovalRequiredPayloadSchema>
export type SecurityApprovalGrantedPayload = z.infer<typeof SecurityApprovalGrantedPayloadSchema>
export type SecurityApprovalDeniedPayload = z.infer<typeof SecurityApprovalDeniedPayloadSchema>
export type SchedulerJobTriggeredPayload = z.infer<typeof SchedulerJobTriggeredPayloadSchema>
export type SystemErrorPayload = z.infer<typeof SystemErrorPayloadSchema>
export type SystemShutdownPayload = z.infer<typeof SystemShutdownPayloadSchema>

// Event type to payload mapping
export interface EventPayloadMap {
  [EventTypes.MESSAGE_INCOMING]: MessageIncomingPayload
  [EventTypes.MESSAGE_OUTGOING]: MessageOutgoingPayload
  [EventTypes.AGENT_THINKING]: AgentThinkingPayload
  [EventTypes.AGENT_RESPONSE]: AgentResponsePayload
  [EventTypes.TOOL_EXECUTING]: ToolExecutingPayload
  [EventTypes.TOOL_COMPLETED]: ToolCompletedPayload
  [EventTypes.TOOL_ERROR]: ToolErrorPayload
  [EventTypes.MEMORY_STORED]: MemoryStoredPayload
  [EventTypes.MEMORY_RETRIEVED]: MemoryRetrievedPayload
  [EventTypes.SECURITY_ALERT]: SecurityAlertPayload
  [EventTypes.SECURITY_APPROVAL_REQUIRED]: SecurityApprovalRequiredPayload
  [EventTypes.SECURITY_APPROVAL_GRANTED]: SecurityApprovalGrantedPayload
  [EventTypes.SECURITY_APPROVAL_DENIED]: SecurityApprovalDeniedPayload
  [EventTypes.SCHEDULER_JOB_TRIGGERED]: SchedulerJobTriggeredPayload
  [EventTypes.SYSTEM_ERROR]: SystemErrorPayload
  [EventTypes.SYSTEM_SHUTDOWN]: SystemShutdownPayload
}

// Schema mapping for validation
const eventSchemaMap: Record<EventType, z.ZodType> = {
  [EventTypes.MESSAGE_INCOMING]: MessageIncomingPayloadSchema,
  [EventTypes.MESSAGE_OUTGOING]: MessageOutgoingPayloadSchema,
  [EventTypes.AGENT_THINKING]: AgentThinkingPayloadSchema,
  [EventTypes.AGENT_RESPONSE]: AgentResponsePayloadSchema,
  [EventTypes.TOOL_EXECUTING]: ToolExecutingPayloadSchema,
  [EventTypes.TOOL_COMPLETED]: ToolCompletedPayloadSchema,
  [EventTypes.TOOL_ERROR]: ToolErrorPayloadSchema,
  [EventTypes.MEMORY_STORED]: MemoryStoredPayloadSchema,
  [EventTypes.MEMORY_RETRIEVED]: MemoryRetrievedPayloadSchema,
  [EventTypes.SECURITY_ALERT]: SecurityAlertPayloadSchema,
  [EventTypes.SECURITY_APPROVAL_REQUIRED]: SecurityApprovalRequiredPayloadSchema,
  [EventTypes.SECURITY_APPROVAL_GRANTED]: SecurityApprovalGrantedPayloadSchema,
  [EventTypes.SECURITY_APPROVAL_DENIED]: SecurityApprovalDeniedPayloadSchema,
  [EventTypes.SCHEDULER_JOB_TRIGGERED]: SchedulerJobTriggeredPayloadSchema,
  [EventTypes.SYSTEM_ERROR]: SystemErrorPayloadSchema,
  [EventTypes.SYSTEM_SHUTDOWN]: SystemShutdownPayloadSchema,
}

// ============================================================================
// Event Wrapper with Metadata
// ============================================================================

export interface Event<T = unknown> {
  eventId: string
  type: EventType | string
  payload: T
  timestamp: number
  correlationId?: string
  source?: string
}

// ============================================================================
// Middleware Types
// ============================================================================

export type MiddlewareNext = () => Promise<void> | void

export type Middleware<T = unknown> = (
  event: Event<T>,
  next: MiddlewareNext
) => Promise<void> | void

export interface MiddlewareEntry {
  pattern: string | RegExp
  handler: Middleware
  priority: number
}

// ============================================================================
// Event History Entry
// ============================================================================

export interface EventHistoryEntry<T = unknown> extends Event<T> {
  processedAt: number
  middlewareApplied: string[]
  listenersNotified: number
}

// ============================================================================
// Subscription Types
// ============================================================================

export type EventHandler<T = unknown> = (event: Event<T>) => Promise<void> | void

export interface Subscription {
  id: string
  pattern: string
  handler: EventHandler
  once: boolean
}

// ============================================================================
// Request-Response Types
// ============================================================================

export interface PendingRequest<T = unknown> {
  resolve: (value: T) => void
  reject: (error: Error) => void
  timeout: NodeJS.Timeout
  responseEvent: string
}

// ============================================================================
// Message Bus Implementation
// ============================================================================

@singleton()
export class MessageBus {
  private emitter: EventEmitter
  private subscriptions: Map<string, Subscription[]>
  private wildcardSubscriptions: Map<string, Subscription[]>
  private middleware: MiddlewareEntry[]
  private eventHistory: EventHistoryEntry[]
  private pendingRequests: Map<string, PendingRequest>
  private maxHistorySize: number
  private historyEnabled: boolean
  private validatePayloads: boolean

  constructor() {
    this.emitter = new EventEmitter()
    this.emitter.setMaxListeners(100)
    this.subscriptions = new Map()
    this.wildcardSubscriptions = new Map()
    this.middleware = []
    this.eventHistory = []
    this.pendingRequests = new Map()
    this.maxHistorySize = 1000
    this.historyEnabled = true
    this.validatePayloads = true
  }

  // --------------------------------------------------------------------------
  // Configuration
  // --------------------------------------------------------------------------

  setMaxHistorySize(size: number): void {
    this.maxHistorySize = size
  }

  enableHistory(enabled: boolean): void {
    this.historyEnabled = enabled
  }

  enablePayloadValidation(enabled: boolean): void {
    this.validatePayloads = enabled
  }

  // --------------------------------------------------------------------------
  // Core Event Methods
  // --------------------------------------------------------------------------

  async emit<K extends EventType>(
    type: K,
    payload: EventPayloadMap[K],
    options?: { correlationId?: string; source?: string }
  ): Promise<void>
  async emit<T = unknown>(
    type: string,
    payload: T,
    options?: { correlationId?: string; source?: string }
  ): Promise<void>
  async emit<T = unknown>(
    type: EventType | string,
    payload: T,
    options: { correlationId?: string; source?: string } = {}
  ): Promise<void> {
    // Validate payload if it's a known event type
    if (this.validatePayloads && type in eventSchemaMap) {
      const schema = eventSchemaMap[type as EventType]
      const result = schema.safeParse(payload)
      if (!result.success) {
        throw new Error(
          `Invalid payload for event ${type}: ${result.error.message}`
        )
      }
    }

    const event: Event<T> = {
      eventId: this.generateEventId(),
      type,
      payload,
      timestamp: Date.now(),
      correlationId: options.correlationId,
      source: options.source,
    }

    // Apply middleware chain
    const appliedMiddleware: string[] = []
    await this.applyMiddleware(event, appliedMiddleware)

    // Get all matching handlers
    const handlers = this.getMatchingHandlers(type)

    // Notify all handlers
    const notificationPromises = handlers.map(async (sub) => {
      try {
        await sub.handler(event)
        if (sub.once) {
          this.unsubscribe(sub.id)
        }
      } catch (error) {
        this.emitSystemError(error as Error, 'event-handler')
      }
    })

    await Promise.all(notificationPromises)

    // Record in history
    if (this.historyEnabled) {
      this.recordEvent(event, appliedMiddleware, handlers.length)
    }
  }

  subscribe<K extends EventType>(
    type: K,
    handler: EventHandler<EventPayloadMap[K]>
  ): string
  subscribe<T = unknown>(
    pattern: string,
    handler: EventHandler<T>
  ): string
  subscribe<T = unknown>(
    pattern: string,
    handler: EventHandler<T>
  ): string {
    const subscription: Subscription = {
      id: this.generateSubscriptionId(),
      pattern,
      handler: handler as EventHandler,
      once: false,
    }

    if (this.isWildcardPattern(pattern)) {
      const wildcardKey = this.getWildcardKey(pattern)
      const existing = this.wildcardSubscriptions.get(wildcardKey) ?? []
      this.wildcardSubscriptions.set(wildcardKey, [...existing, subscription])
    } else {
      const existing = this.subscriptions.get(pattern) ?? []
      this.subscriptions.set(pattern, [...existing, subscription])
    }

    return subscription.id
  }

  once<K extends EventType>(
    type: K,
    handler: EventHandler<EventPayloadMap[K]>
  ): string
  once<T = unknown>(
    pattern: string,
    handler: EventHandler<T>
  ): string
  once<T = unknown>(
    pattern: string,
    handler: EventHandler<T>
  ): string {
    const subscription: Subscription = {
      id: this.generateSubscriptionId(),
      pattern,
      handler: handler as EventHandler,
      once: true,
    }

    if (this.isWildcardPattern(pattern)) {
      const wildcardKey = this.getWildcardKey(pattern)
      const existing = this.wildcardSubscriptions.get(wildcardKey) ?? []
      this.wildcardSubscriptions.set(wildcardKey, [...existing, subscription])
    } else {
      const existing = this.subscriptions.get(pattern) ?? []
      this.subscriptions.set(pattern, [...existing, subscription])
    }

    return subscription.id
  }

  unsubscribe(subscriptionId: string): boolean {
    // Check exact subscriptions
    for (const [pattern, subs] of this.subscriptions) {
      const index = subs.findIndex((s) => s.id === subscriptionId)
      if (index !== -1) {
        const updated = subs.filter((s) => s.id !== subscriptionId)
        if (updated.length === 0) {
          this.subscriptions.delete(pattern)
        } else {
          this.subscriptions.set(pattern, updated)
        }
        return true
      }
    }

    // Check wildcard subscriptions
    for (const [pattern, subs] of this.wildcardSubscriptions) {
      const index = subs.findIndex((s) => s.id === subscriptionId)
      if (index !== -1) {
        const updated = subs.filter((s) => s.id !== subscriptionId)
        if (updated.length === 0) {
          this.wildcardSubscriptions.delete(pattern)
        } else {
          this.wildcardSubscriptions.set(pattern, updated)
        }
        return true
      }
    }

    return false
  }

  unsubscribeAll(pattern?: string): void {
    if (pattern) {
      if (this.isWildcardPattern(pattern)) {
        const wildcardKey = this.getWildcardKey(pattern)
        this.wildcardSubscriptions.delete(wildcardKey)
      } else {
        this.subscriptions.delete(pattern)
      }
    } else {
      this.subscriptions.clear()
      this.wildcardSubscriptions.clear()
    }
  }

  // --------------------------------------------------------------------------
  // Middleware
  // --------------------------------------------------------------------------

  use(
    pattern: string | RegExp,
    handler: Middleware,
    priority: number = 0
  ): void {
    this.middleware.push({ pattern, handler, priority })
    // Sort by priority (higher first)
    this.middleware.sort((a, b) => b.priority - a.priority)
  }

  removeMiddleware(pattern: string | RegExp): boolean {
    const patternStr = pattern.toString()
    const index = this.middleware.findIndex(
      (m) => m.pattern.toString() === patternStr
    )
    if (index !== -1) {
      this.middleware.splice(index, 1)
      return true
    }
    return false
  }

  clearMiddleware(): void {
    this.middleware = []
  }

  private async applyMiddleware<T>(
    event: Event<T>,
    appliedMiddleware: string[]
  ): Promise<void> {
    const matchingMiddleware = this.middleware.filter((m) =>
      this.matchesMiddlewarePattern(event.type, m.pattern)
    )

    if (matchingMiddleware.length === 0) {
      return
    }

    let index = 0

    const executeNext = async (): Promise<void> => {
      if (index >= matchingMiddleware.length) {
        return
      }

      const current = matchingMiddleware[index]
      index++
      appliedMiddleware.push(current.pattern.toString())

      await current.handler(event, executeNext)
    }

    await executeNext()
  }

  private matchesMiddlewarePattern(
    eventType: string,
    pattern: string | RegExp
  ): boolean {
    if (pattern instanceof RegExp) {
      return pattern.test(eventType)
    }

    if (pattern === '*') {
      return true
    }

    if (pattern.endsWith('.*')) {
      const prefix = pattern.slice(0, -2)
      return eventType.startsWith(prefix + '.')
    }

    return eventType === pattern
  }

  // --------------------------------------------------------------------------
  // Request-Response Pattern
  // --------------------------------------------------------------------------

  async request<TReq, TRes>(
    requestEvent: EventType | string,
    requestPayload: TReq,
    responseEvent: EventType | string,
    timeoutMs: number = 30000,
    options?: { correlationId?: string; source?: string }
  ): Promise<Event<TRes>> {
    const correlationId = options?.correlationId ?? this.generateEventId()

    return new Promise<Event<TRes>>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(correlationId)
        this.unsubscribe(subscriptionId)
        reject(new Error(`Request timeout after ${timeoutMs}ms`))
      }, timeoutMs)

      const pendingRequest: PendingRequest<Event<TRes>> = {
        resolve,
        reject,
        timeout,
        responseEvent: responseEvent as string,
      }

      this.pendingRequests.set(correlationId, pendingRequest as PendingRequest)

      // Subscribe to response
      const subscriptionId = this.once<TRes>(
        responseEvent as string,
        (event) => {
          if (event.correlationId === correlationId) {
            clearTimeout(timeout)
            this.pendingRequests.delete(correlationId)
            resolve(event)
          }
        }
      )

      // Emit the request
      this.emit(requestEvent as string, requestPayload, {
        ...options,
        correlationId,
      }).catch((error) => {
        clearTimeout(timeout)
        this.pendingRequests.delete(correlationId)
        this.unsubscribe(subscriptionId)
        reject(error)
      })
    })
  }

  respond<T>(
    originalEvent: Event,
    responseEvent: EventType | string,
    payload: T
  ): Promise<void> {
    return this.emit(responseEvent as string, payload, {
      correlationId: originalEvent.correlationId,
      source: originalEvent.source,
    })
  }

  // --------------------------------------------------------------------------
  // Event History
  // --------------------------------------------------------------------------

  getHistory(): EventHistoryEntry[] {
    return [...this.eventHistory]
  }

  getHistoryByType(type: string): EventHistoryEntry[] {
    return this.eventHistory.filter((entry) => {
      if (this.isWildcardPattern(type)) {
        return this.matchesWildcard(entry.type, type)
      }
      return entry.type === type
    })
  }

  getHistoryByCorrelationId(correlationId: string): EventHistoryEntry[] {
    return this.eventHistory.filter(
      (entry) => entry.correlationId === correlationId
    )
  }

  getHistorySince(timestamp: number): EventHistoryEntry[] {
    return this.eventHistory.filter((entry) => entry.timestamp >= timestamp)
  }

  clearHistory(): void {
    this.eventHistory = []
  }

  async replay(
    events: EventHistoryEntry[],
    options?: { speedMultiplier?: number; preserveTiming?: boolean }
  ): Promise<void> {
    const { speedMultiplier = 1, preserveTiming = false } = options ?? {}

    if (!preserveTiming) {
      // Replay all events immediately
      for (const entry of events) {
        await this.emit(entry.type as string, entry.payload, {
          correlationId: entry.correlationId,
          source: `replay:${entry.source ?? 'unknown'}`,
        })
      }
      return
    }

    // Replay with timing preserved
    const sortedEvents = [...events].sort((a, b) => a.timestamp - b.timestamp)

    for (let i = 0; i < sortedEvents.length; i++) {
      const entry = sortedEvents[i]
      const nextEntry = sortedEvents[i + 1]

      await this.emit(entry.type as string, entry.payload, {
        correlationId: entry.correlationId,
        source: `replay:${entry.source ?? 'unknown'}`,
      })

      if (nextEntry && preserveTiming) {
        const delay = (nextEntry.timestamp - entry.timestamp) / speedMultiplier
        if (delay > 0) {
          await this.sleep(delay)
        }
      }
    }
  }

  private recordEvent<T>(
    event: Event<T>,
    appliedMiddleware: string[],
    listenersNotified: number
  ): void {
    const historyEntry: EventHistoryEntry<T> = {
      ...event,
      processedAt: Date.now(),
      middlewareApplied: appliedMiddleware,
      listenersNotified,
    }

    this.eventHistory.push(historyEntry as EventHistoryEntry)

    // Trim history if needed
    if (this.eventHistory.length > this.maxHistorySize) {
      this.eventHistory = this.eventHistory.slice(-this.maxHistorySize)
    }
  }

  // --------------------------------------------------------------------------
  // Wildcard Support
  // --------------------------------------------------------------------------

  private isWildcardPattern(pattern: string): boolean {
    return pattern.includes('*')
  }

  private getWildcardKey(pattern: string): string {
    // e.g., "tool.*" -> "tool"
    return pattern.replace(/\.\*$/, '')
  }

  private matchesWildcard(eventType: string, pattern: string): boolean {
    if (pattern === '*') {
      return true
    }

    if (pattern.endsWith('.*')) {
      const prefix = pattern.slice(0, -2)
      return eventType.startsWith(prefix + '.')
    }

    // Support more complex patterns like "*.completed"
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(2)
      return eventType.endsWith('.' + suffix)
    }

    return eventType === pattern
  }

  private getMatchingHandlers(eventType: string): Subscription[] {
    const handlers: Subscription[] = []

    // Add exact match subscriptions
    const exactSubs = this.subscriptions.get(eventType) ?? []
    handlers.push(...exactSubs)

    // Add wildcard match subscriptions
    for (const [, subs] of this.wildcardSubscriptions) {
      for (const sub of subs) {
        if (this.matchesWildcard(eventType, sub.pattern)) {
          handlers.push(sub)
        }
      }
    }

    return handlers
  }

  // --------------------------------------------------------------------------
  // Utility Methods
  // --------------------------------------------------------------------------

  private generateEventId(): string {
    return crypto.randomUUID()
  }

  private generateSubscriptionId(): string {
    return `sub_${crypto.randomUUID()}`
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  private emitSystemError(error: Error, component: string): void {
    // Use setImmediate to avoid blocking the current event processing
    setImmediate(() => {
      this.emit(EventTypes.SYSTEM_ERROR, {
        errorId: this.generateEventId(),
        code: 'HANDLER_ERROR',
        message: error.message,
        stack: error.stack,
        component,
        fatal: false,
      }).catch(() => {
        // Avoid infinite loop if system error handler also fails
      })
    })
  }

  // --------------------------------------------------------------------------
  // Statistics & Debugging
  // --------------------------------------------------------------------------

  getStats(): {
    subscriptionCount: number
    wildcardSubscriptionCount: number
    middlewareCount: number
    historySize: number
    pendingRequestCount: number
  } {
    let subscriptionCount = 0
    for (const subs of this.subscriptions.values()) {
      subscriptionCount += subs.length
    }

    let wildcardSubscriptionCount = 0
    for (const subs of this.wildcardSubscriptions.values()) {
      wildcardSubscriptionCount += subs.length
    }

    return {
      subscriptionCount,
      wildcardSubscriptionCount,
      middlewareCount: this.middleware.length,
      historySize: this.eventHistory.length,
      pendingRequestCount: this.pendingRequests.size,
    }
  }

  listSubscriptions(): Array<{
    id: string
    pattern: string
    isWildcard: boolean
    once: boolean
  }> {
    const result: Array<{
      id: string
      pattern: string
      isWildcard: boolean
      once: boolean
    }> = []

    for (const subs of this.subscriptions.values()) {
      for (const sub of subs) {
        result.push({
          id: sub.id,
          pattern: sub.pattern,
          isWildcard: false,
          once: sub.once,
        })
      }
    }

    for (const subs of this.wildcardSubscriptions.values()) {
      for (const sub of subs) {
        result.push({
          id: sub.id,
          pattern: sub.pattern,
          isWildcard: true,
          once: sub.once,
        })
      }
    }

    return result
  }

  // --------------------------------------------------------------------------
  // Lifecycle
  // --------------------------------------------------------------------------

  async shutdown(): Promise<void> {
    // Cancel pending requests
    for (const [correlationId, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout)
      pending.reject(new Error('MessageBus shutting down'))
      this.pendingRequests.delete(correlationId)
    }

    // Emit shutdown event
    await this.emit(EventTypes.SYSTEM_SHUTDOWN, {
      reason: 'graceful',
      initiatedBy: 'MessageBus',
      message: 'MessageBus shutdown initiated',
    })

    // Clear all subscriptions
    this.unsubscribeAll()
    this.clearMiddleware()

    // Remove all listeners from the underlying emitter
    this.emitter.removeAllListeners()
  }
}

// ============================================================================
// Singleton Access
// ============================================================================

export function getMessageBus(): MessageBus {
  return container.resolve(MessageBus)
}
