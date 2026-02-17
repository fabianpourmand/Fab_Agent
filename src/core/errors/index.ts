/**
 * Fab_agent Error Handling System
 *
 * Comprehensive error classes and utilities for the AI agent framework.
 */

// =============================================================================
// Error Codes
// =============================================================================

export const ErrorCode = {
  // Provider errors (1xx)
  PROVIDER_ERROR: 'PROVIDER_ERROR',
  PROVIDER_RATE_LIMITED: 'PROVIDER_RATE_LIMITED',
  PROVIDER_AUTH_FAILED: 'PROVIDER_AUTH_FAILED',
  PROVIDER_NETWORK_ERROR: 'PROVIDER_NETWORK_ERROR',
  PROVIDER_INVALID_RESPONSE: 'PROVIDER_INVALID_RESPONSE',
  PROVIDER_MODEL_NOT_FOUND: 'PROVIDER_MODEL_NOT_FOUND',
  PROVIDER_CONTEXT_EXCEEDED: 'PROVIDER_CONTEXT_EXCEEDED',
  PROVIDER_CONTENT_FILTERED: 'PROVIDER_CONTENT_FILTERED',

  // Channel errors (2xx)
  CHANNEL_ERROR: 'CHANNEL_ERROR',
  CHANNEL_DISCONNECTED: 'CHANNEL_DISCONNECTED',
  CHANNEL_CONNECTION_FAILED: 'CHANNEL_CONNECTION_FAILED',
  CHANNEL_MESSAGE_FAILED: 'CHANNEL_MESSAGE_FAILED',
  CHANNEL_INVALID_MESSAGE: 'CHANNEL_INVALID_MESSAGE',
  CHANNEL_RATE_LIMITED: 'CHANNEL_RATE_LIMITED',
  CHANNEL_NOT_FOUND: 'CHANNEL_NOT_FOUND',

  // Memory errors (3xx)
  MEMORY_ERROR: 'MEMORY_ERROR',
  MEMORY_NOT_FOUND: 'MEMORY_NOT_FOUND',
  MEMORY_STORE_FAILED: 'MEMORY_STORE_FAILED',
  MEMORY_RETRIEVE_FAILED: 'MEMORY_RETRIEVE_FAILED',
  MEMORY_INDEX_FAILED: 'MEMORY_INDEX_FAILED',
  MEMORY_CAPACITY_EXCEEDED: 'MEMORY_CAPACITY_EXCEEDED',
  MEMORY_CORRUPTED: 'MEMORY_CORRUPTED',

  // Tool errors (4xx)
  TOOL_ERROR: 'TOOL_ERROR',
  TOOL_EXECUTION_FAILED: 'TOOL_EXECUTION_FAILED',
  TOOL_NOT_FOUND: 'TOOL_NOT_FOUND',
  TOOL_INVALID_INPUT: 'TOOL_INVALID_INPUT',
  TOOL_PERMISSION_DENIED: 'TOOL_PERMISSION_DENIED',
  TOOL_TIMEOUT: 'TOOL_TIMEOUT',

  // Security errors (5xx)
  SECURITY_ERROR: 'SECURITY_ERROR',
  SECURITY_INJECTION_DETECTED: 'SECURITY_INJECTION_DETECTED',
  SECURITY_LEAK_DETECTED: 'SECURITY_LEAK_DETECTED',
  SECURITY_UNAUTHORIZED: 'SECURITY_UNAUTHORIZED',
  SECURITY_TOKEN_EXPIRED: 'SECURITY_TOKEN_EXPIRED',
  SECURITY_TOKEN_INVALID: 'SECURITY_TOKEN_INVALID',
  SECURITY_PAIRING_FAILED: 'SECURITY_PAIRING_FAILED',
  SECURITY_BLOCKLIST_VIOLATION: 'SECURITY_BLOCKLIST_VIOLATION',
  SECURITY_APPROVAL_REQUIRED: 'SECURITY_APPROVAL_REQUIRED',

  // Agent errors (6xx)
  AGENT_ERROR: 'AGENT_ERROR',
  AGENT_SPAWN_FAILED: 'AGENT_SPAWN_FAILED',
  AGENT_NOT_FOUND: 'AGENT_NOT_FOUND',
  AGENT_COMMUNICATION_FAILED: 'AGENT_COMMUNICATION_FAILED',
  AGENT_ORCHESTRATION_FAILED: 'AGENT_ORCHESTRATION_FAILED',
  AGENT_MAX_ITERATIONS_EXCEEDED: 'AGENT_MAX_ITERATIONS_EXCEEDED',
  AGENT_LOOP_DETECTED: 'AGENT_LOOP_DETECTED',

  // Scheduler errors (7xx)
  SCHEDULER_ERROR: 'SCHEDULER_ERROR',
  SCHEDULER_JOB_FAILED: 'SCHEDULER_JOB_FAILED',
  SCHEDULER_JOB_NOT_FOUND: 'SCHEDULER_JOB_NOT_FOUND',
  SCHEDULER_INVALID_CRON: 'SCHEDULER_INVALID_CRON',
  SCHEDULER_CONFLICT: 'SCHEDULER_CONFLICT',

  // Workspace errors (8xx)
  WORKSPACE_ERROR: 'WORKSPACE_ERROR',
  WORKSPACE_LOAD_FAILED: 'WORKSPACE_LOAD_FAILED',
  WORKSPACE_NOT_FOUND: 'WORKSPACE_NOT_FOUND',
  WORKSPACE_ISOLATION_VIOLATED: 'WORKSPACE_ISOLATION_VIOLATED',
  WORKSPACE_PERMISSION_DENIED: 'WORKSPACE_PERMISSION_DENIED',

  // Validation errors (9xx)
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  VALIDATION_REQUIRED_FIELD: 'VALIDATION_REQUIRED_FIELD',
  VALIDATION_INVALID_TYPE: 'VALIDATION_INVALID_TYPE',
  VALIDATION_INVALID_FORMAT: 'VALIDATION_INVALID_FORMAT',
  VALIDATION_OUT_OF_RANGE: 'VALIDATION_OUT_OF_RANGE',
  VALIDATION_SCHEMA_FAILED: 'VALIDATION_SCHEMA_FAILED',

  // Configuration errors (10xx)
  CONFIGURATION_ERROR: 'CONFIGURATION_ERROR',
  CONFIGURATION_MISSING: 'CONFIGURATION_MISSING',
  CONFIGURATION_INVALID: 'CONFIGURATION_INVALID',
  CONFIGURATION_ENV_MISSING: 'CONFIGURATION_ENV_MISSING',

  // Timeout errors (11xx)
  TIMEOUT_ERROR: 'TIMEOUT_ERROR',
  TIMEOUT_OPERATION: 'TIMEOUT_OPERATION',
  TIMEOUT_CONNECTION: 'TIMEOUT_CONNECTION',
  TIMEOUT_REQUEST: 'TIMEOUT_REQUEST',
} as const

export type ErrorCodeType = (typeof ErrorCode)[keyof typeof ErrorCode]

// =============================================================================
// HTTP Status Code Mapping
// =============================================================================

const errorCodeToHttpStatus: Record<ErrorCodeType, number> = {
  // Provider errors
  [ErrorCode.PROVIDER_ERROR]: 502,
  [ErrorCode.PROVIDER_RATE_LIMITED]: 429,
  [ErrorCode.PROVIDER_AUTH_FAILED]: 401,
  [ErrorCode.PROVIDER_NETWORK_ERROR]: 503,
  [ErrorCode.PROVIDER_INVALID_RESPONSE]: 502,
  [ErrorCode.PROVIDER_MODEL_NOT_FOUND]: 404,
  [ErrorCode.PROVIDER_CONTEXT_EXCEEDED]: 413,
  [ErrorCode.PROVIDER_CONTENT_FILTERED]: 451,

  // Channel errors
  [ErrorCode.CHANNEL_ERROR]: 500,
  [ErrorCode.CHANNEL_DISCONNECTED]: 503,
  [ErrorCode.CHANNEL_CONNECTION_FAILED]: 503,
  [ErrorCode.CHANNEL_MESSAGE_FAILED]: 500,
  [ErrorCode.CHANNEL_INVALID_MESSAGE]: 400,
  [ErrorCode.CHANNEL_RATE_LIMITED]: 429,
  [ErrorCode.CHANNEL_NOT_FOUND]: 404,

  // Memory errors
  [ErrorCode.MEMORY_ERROR]: 500,
  [ErrorCode.MEMORY_NOT_FOUND]: 404,
  [ErrorCode.MEMORY_STORE_FAILED]: 500,
  [ErrorCode.MEMORY_RETRIEVE_FAILED]: 500,
  [ErrorCode.MEMORY_INDEX_FAILED]: 500,
  [ErrorCode.MEMORY_CAPACITY_EXCEEDED]: 507,
  [ErrorCode.MEMORY_CORRUPTED]: 500,

  // Tool errors
  [ErrorCode.TOOL_ERROR]: 500,
  [ErrorCode.TOOL_EXECUTION_FAILED]: 500,
  [ErrorCode.TOOL_NOT_FOUND]: 404,
  [ErrorCode.TOOL_INVALID_INPUT]: 400,
  [ErrorCode.TOOL_PERMISSION_DENIED]: 403,
  [ErrorCode.TOOL_TIMEOUT]: 408,

  // Security errors
  [ErrorCode.SECURITY_ERROR]: 403,
  [ErrorCode.SECURITY_INJECTION_DETECTED]: 400,
  [ErrorCode.SECURITY_LEAK_DETECTED]: 500,
  [ErrorCode.SECURITY_UNAUTHORIZED]: 401,
  [ErrorCode.SECURITY_TOKEN_EXPIRED]: 401,
  [ErrorCode.SECURITY_TOKEN_INVALID]: 401,
  [ErrorCode.SECURITY_PAIRING_FAILED]: 401,
  [ErrorCode.SECURITY_BLOCKLIST_VIOLATION]: 403,
  [ErrorCode.SECURITY_APPROVAL_REQUIRED]: 403,

  // Agent errors
  [ErrorCode.AGENT_ERROR]: 500,
  [ErrorCode.AGENT_SPAWN_FAILED]: 500,
  [ErrorCode.AGENT_NOT_FOUND]: 404,
  [ErrorCode.AGENT_COMMUNICATION_FAILED]: 500,
  [ErrorCode.AGENT_ORCHESTRATION_FAILED]: 500,
  [ErrorCode.AGENT_MAX_ITERATIONS_EXCEEDED]: 500,
  [ErrorCode.AGENT_LOOP_DETECTED]: 508,

  // Scheduler errors
  [ErrorCode.SCHEDULER_ERROR]: 500,
  [ErrorCode.SCHEDULER_JOB_FAILED]: 500,
  [ErrorCode.SCHEDULER_JOB_NOT_FOUND]: 404,
  [ErrorCode.SCHEDULER_INVALID_CRON]: 400,
  [ErrorCode.SCHEDULER_CONFLICT]: 409,

  // Workspace errors
  [ErrorCode.WORKSPACE_ERROR]: 500,
  [ErrorCode.WORKSPACE_LOAD_FAILED]: 500,
  [ErrorCode.WORKSPACE_NOT_FOUND]: 404,
  [ErrorCode.WORKSPACE_ISOLATION_VIOLATED]: 403,
  [ErrorCode.WORKSPACE_PERMISSION_DENIED]: 403,

  // Validation errors
  [ErrorCode.VALIDATION_ERROR]: 400,
  [ErrorCode.VALIDATION_REQUIRED_FIELD]: 400,
  [ErrorCode.VALIDATION_INVALID_TYPE]: 400,
  [ErrorCode.VALIDATION_INVALID_FORMAT]: 400,
  [ErrorCode.VALIDATION_OUT_OF_RANGE]: 400,
  [ErrorCode.VALIDATION_SCHEMA_FAILED]: 400,

  // Configuration errors
  [ErrorCode.CONFIGURATION_ERROR]: 500,
  [ErrorCode.CONFIGURATION_MISSING]: 500,
  [ErrorCode.CONFIGURATION_INVALID]: 500,
  [ErrorCode.CONFIGURATION_ENV_MISSING]: 500,

  // Timeout errors
  [ErrorCode.TIMEOUT_ERROR]: 408,
  [ErrorCode.TIMEOUT_OPERATION]: 408,
  [ErrorCode.TIMEOUT_CONNECTION]: 408,
  [ErrorCode.TIMEOUT_REQUEST]: 408,
}

// =============================================================================
// Retryable Error Codes
// =============================================================================

const retryableErrorCodes: Set<ErrorCodeType> = new Set([
  ErrorCode.PROVIDER_RATE_LIMITED,
  ErrorCode.PROVIDER_NETWORK_ERROR,
  ErrorCode.CHANNEL_DISCONNECTED,
  ErrorCode.CHANNEL_CONNECTION_FAILED,
  ErrorCode.CHANNEL_RATE_LIMITED,
  ErrorCode.MEMORY_STORE_FAILED,
  ErrorCode.MEMORY_RETRIEVE_FAILED,
  ErrorCode.TOOL_TIMEOUT,
  ErrorCode.TIMEOUT_ERROR,
  ErrorCode.TIMEOUT_OPERATION,
  ErrorCode.TIMEOUT_CONNECTION,
  ErrorCode.TIMEOUT_REQUEST,
  ErrorCode.AGENT_COMMUNICATION_FAILED,
  ErrorCode.SCHEDULER_JOB_FAILED,
])

// =============================================================================
// Base Error Class
// =============================================================================

export interface FabAgentErrorJSON {
  name: string
  message: string
  code: ErrorCodeType
  statusCode: number
  details?: Record<string, unknown>
  timestamp: string
  stack?: string
  cause?: unknown
}

export interface FabAgentErrorOptions {
  code: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
}

export class FabAgentError extends Error {
  public readonly code: ErrorCodeType
  public readonly statusCode: number
  public readonly details?: Record<string, unknown>
  public readonly timestamp: Date

  constructor(message: string, options: FabAgentErrorOptions) {
    super(message)
    this.name = this.constructor.name
    this.code = options.code
    this.statusCode = options.statusCode ?? errorCodeToHttpStatus[options.code] ?? 500
    this.details = options.details
    this.timestamp = new Date()

    if (options.cause) {
      this.cause = options.cause
    }

    // Maintains proper stack trace for where error was thrown
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor)
    }
  }

  toJSON(): FabAgentErrorJSON {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      details: this.details,
      timestamp: this.timestamp.toISOString(),
      stack: this.stack,
      cause: this.cause instanceof Error ? this.cause.message : this.cause,
    }
  }

  toString(): string {
    return `${this.name} [${this.code}]: ${this.message}`
  }
}

// =============================================================================
// Provider Error
// =============================================================================

export interface ProviderErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  provider?: string
  model?: string
  retryAfter?: number
}

export class ProviderError extends FabAgentError {
  public readonly provider?: string
  public readonly model?: string
  public readonly retryAfter?: number

  constructor(message: string, options: ProviderErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.PROVIDER_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        provider: options.provider,
        model: options.model,
        retryAfter: options.retryAfter,
      },
      cause: options.cause,
    })
    this.provider = options.provider
    this.model = options.model
    this.retryAfter = options.retryAfter
  }

  static rateLimited(provider: string, retryAfter?: number): ProviderError {
    return new ProviderError(
      `Rate limited by ${provider}${retryAfter ? `. Retry after ${retryAfter}s` : ''}`,
      {
        code: ErrorCode.PROVIDER_RATE_LIMITED,
        provider,
        retryAfter,
      }
    )
  }

  static authFailed(provider: string, reason?: string): ProviderError {
    return new ProviderError(
      `Authentication failed for ${provider}${reason ? `: ${reason}` : ''}`,
      {
        code: ErrorCode.PROVIDER_AUTH_FAILED,
        provider,
      }
    )
  }

  static networkError(provider: string, cause?: Error): ProviderError {
    return new ProviderError(`Network error connecting to ${provider}`, {
      code: ErrorCode.PROVIDER_NETWORK_ERROR,
      provider,
      cause,
    })
  }

  static contextExceeded(provider: string, model: string, tokenCount: number, maxTokens: number): ProviderError {
    return new ProviderError(
      `Context length exceeded for ${model}: ${tokenCount} tokens (max: ${maxTokens})`,
      {
        code: ErrorCode.PROVIDER_CONTEXT_EXCEEDED,
        provider,
        model,
        details: { tokenCount, maxTokens },
      }
    )
  }
}

// =============================================================================
// Channel Error
// =============================================================================

export interface ChannelErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  channel?: string
  messageId?: string
}

export class ChannelError extends FabAgentError {
  public readonly channel?: string
  public readonly messageId?: string

  constructor(message: string, options: ChannelErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.CHANNEL_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        channel: options.channel,
        messageId: options.messageId,
      },
      cause: options.cause,
    })
    this.channel = options.channel
    this.messageId = options.messageId
  }

  static disconnected(channel: string): ChannelError {
    return new ChannelError(`Channel ${channel} disconnected`, {
      code: ErrorCode.CHANNEL_DISCONNECTED,
      channel,
    })
  }

  static connectionFailed(channel: string, cause?: Error): ChannelError {
    return new ChannelError(`Failed to connect to channel ${channel}`, {
      code: ErrorCode.CHANNEL_CONNECTION_FAILED,
      channel,
      cause,
    })
  }

  static messageFailed(channel: string, messageId: string, reason?: string): ChannelError {
    return new ChannelError(
      `Failed to send message to ${channel}${reason ? `: ${reason}` : ''}`,
      {
        code: ErrorCode.CHANNEL_MESSAGE_FAILED,
        channel,
        messageId,
      }
    )
  }
}

// =============================================================================
// Memory Error
// =============================================================================

export interface MemoryErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  store?: string
  key?: string
}

export class MemoryError extends FabAgentError {
  public readonly store?: string
  public readonly key?: string

  constructor(message: string, options: MemoryErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.MEMORY_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        store: options.store,
        key: options.key,
      },
      cause: options.cause,
    })
    this.store = options.store
    this.key = options.key
  }

  static notFound(store: string, key: string): MemoryError {
    return new MemoryError(`Memory key '${key}' not found in store '${store}'`, {
      code: ErrorCode.MEMORY_NOT_FOUND,
      store,
      key,
    })
  }

  static storeFailed(store: string, key: string, cause?: Error): MemoryError {
    return new MemoryError(`Failed to store '${key}' in '${store}'`, {
      code: ErrorCode.MEMORY_STORE_FAILED,
      store,
      key,
      cause,
    })
  }

  static capacityExceeded(store: string, currentSize: number, maxSize: number): MemoryError {
    return new MemoryError(
      `Memory store '${store}' capacity exceeded: ${currentSize}/${maxSize}`,
      {
        code: ErrorCode.MEMORY_CAPACITY_EXCEEDED,
        store,
        details: { currentSize, maxSize },
      }
    )
  }
}

// =============================================================================
// Tool Error
// =============================================================================

export interface ToolErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  tool?: string
  input?: unknown
}

export class ToolError extends FabAgentError {
  public readonly tool?: string
  public readonly input?: unknown

  constructor(message: string, options: ToolErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.TOOL_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        tool: options.tool,
      },
      cause: options.cause,
    })
    this.tool = options.tool
    this.input = options.input
  }

  static executionFailed(tool: string, cause?: Error): ToolError {
    return new ToolError(`Tool '${tool}' execution failed`, {
      code: ErrorCode.TOOL_EXECUTION_FAILED,
      tool,
      cause,
    })
  }

  static notFound(tool: string): ToolError {
    return new ToolError(`Tool '${tool}' not found`, {
      code: ErrorCode.TOOL_NOT_FOUND,
      tool,
    })
  }

  static invalidInput(tool: string, reason: string, input?: unknown): ToolError {
    return new ToolError(`Invalid input for tool '${tool}': ${reason}`, {
      code: ErrorCode.TOOL_INVALID_INPUT,
      tool,
      input,
    })
  }

  static timeout(tool: string, timeoutMs: number): ToolError {
    return new ToolError(`Tool '${tool}' timed out after ${timeoutMs}ms`, {
      code: ErrorCode.TOOL_TIMEOUT,
      tool,
      details: { timeoutMs },
    })
  }
}

// =============================================================================
// Security Error
// =============================================================================

export interface SecurityErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  userId?: string
  resource?: string
  action?: string
}

export class SecurityError extends FabAgentError {
  public readonly userId?: string
  public readonly resource?: string
  public readonly action?: string

  constructor(message: string, options: SecurityErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.SECURITY_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        userId: options.userId,
        resource: options.resource,
        action: options.action,
      },
      cause: options.cause,
    })
    this.userId = options.userId
    this.resource = options.resource
    this.action = options.action
  }

  static injectionDetected(type: string, content?: string): SecurityError {
    return new SecurityError(`Injection attempt detected: ${type}`, {
      code: ErrorCode.SECURITY_INJECTION_DETECTED,
      details: { injectionType: type, content: content?.substring(0, 100) },
    })
  }

  static leakDetected(dataType: string, location?: string): SecurityError {
    return new SecurityError(`Potential data leak detected: ${dataType}`, {
      code: ErrorCode.SECURITY_LEAK_DETECTED,
      details: { dataType, location },
    })
  }

  static unauthorized(resource: string, action: string, userId?: string): SecurityError {
    return new SecurityError(
      `Unauthorized access to ${resource} for action '${action}'`,
      {
        code: ErrorCode.SECURITY_UNAUTHORIZED,
        resource,
        action,
        userId,
      }
    )
  }

  static tokenExpired(userId?: string): SecurityError {
    return new SecurityError('Authentication token has expired', {
      code: ErrorCode.SECURITY_TOKEN_EXPIRED,
      userId,
    })
  }

  static tokenInvalid(reason?: string): SecurityError {
    return new SecurityError(`Invalid authentication token${reason ? `: ${reason}` : ''}`, {
      code: ErrorCode.SECURITY_TOKEN_INVALID,
    })
  }

  static blocklistViolation(item: string, blocklist: string): SecurityError {
    return new SecurityError(`Blocklist violation: '${item}' is in blocklist '${blocklist}'`, {
      code: ErrorCode.SECURITY_BLOCKLIST_VIOLATION,
      details: { item, blocklist },
    })
  }

  static approvalRequired(action: string, resource?: string): SecurityError {
    return new SecurityError(`Approval required for action '${action}'`, {
      code: ErrorCode.SECURITY_APPROVAL_REQUIRED,
      action,
      resource,
    })
  }
}

// =============================================================================
// Agent Error
// =============================================================================

export interface AgentErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  agentId?: string
  parentAgentId?: string
  iteration?: number
}

export class AgentError extends FabAgentError {
  public readonly agentId?: string
  public readonly parentAgentId?: string
  public readonly iteration?: number

  constructor(message: string, options: AgentErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.AGENT_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        agentId: options.agentId,
        parentAgentId: options.parentAgentId,
        iteration: options.iteration,
      },
      cause: options.cause,
    })
    this.agentId = options.agentId
    this.parentAgentId = options.parentAgentId
    this.iteration = options.iteration
  }

  static spawnFailed(agentId: string, cause?: Error): AgentError {
    return new AgentError(`Failed to spawn agent '${agentId}'`, {
      code: ErrorCode.AGENT_SPAWN_FAILED,
      agentId,
      cause,
    })
  }

  static notFound(agentId: string): AgentError {
    return new AgentError(`Agent '${agentId}' not found`, {
      code: ErrorCode.AGENT_NOT_FOUND,
      agentId,
    })
  }

  static maxIterationsExceeded(agentId: string, maxIterations: number): AgentError {
    return new AgentError(
      `Agent '${agentId}' exceeded maximum iterations: ${maxIterations}`,
      {
        code: ErrorCode.AGENT_MAX_ITERATIONS_EXCEEDED,
        agentId,
        iteration: maxIterations,
      }
    )
  }

  static loopDetected(agentId: string, iteration: number): AgentError {
    return new AgentError(`Loop detected in agent '${agentId}' at iteration ${iteration}`, {
      code: ErrorCode.AGENT_LOOP_DETECTED,
      agentId,
      iteration,
    })
  }

  static orchestrationFailed(reason: string, cause?: Error): AgentError {
    return new AgentError(`Agent orchestration failed: ${reason}`, {
      code: ErrorCode.AGENT_ORCHESTRATION_FAILED,
      cause,
    })
  }
}

// =============================================================================
// Scheduler Error
// =============================================================================

export interface SchedulerErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  jobId?: string
  cronExpression?: string
}

export class SchedulerError extends FabAgentError {
  public readonly jobId?: string
  public readonly cronExpression?: string

  constructor(message: string, options: SchedulerErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.SCHEDULER_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        jobId: options.jobId,
        cronExpression: options.cronExpression,
      },
      cause: options.cause,
    })
    this.jobId = options.jobId
    this.cronExpression = options.cronExpression
  }

  static jobFailed(jobId: string, cause?: Error): SchedulerError {
    return new SchedulerError(`Scheduled job '${jobId}' failed`, {
      code: ErrorCode.SCHEDULER_JOB_FAILED,
      jobId,
      cause,
    })
  }

  static jobNotFound(jobId: string): SchedulerError {
    return new SchedulerError(`Scheduled job '${jobId}' not found`, {
      code: ErrorCode.SCHEDULER_JOB_NOT_FOUND,
      jobId,
    })
  }

  static invalidCron(cronExpression: string, reason?: string): SchedulerError {
    return new SchedulerError(
      `Invalid cron expression '${cronExpression}'${reason ? `: ${reason}` : ''}`,
      {
        code: ErrorCode.SCHEDULER_INVALID_CRON,
        cronExpression,
      }
    )
  }

  static conflict(jobId: string, existingJobId: string): SchedulerError {
    return new SchedulerError(
      `Scheduling conflict: job '${jobId}' conflicts with '${existingJobId}'`,
      {
        code: ErrorCode.SCHEDULER_CONFLICT,
        jobId,
        details: { existingJobId },
      }
    )
  }
}

// =============================================================================
// Workspace Error
// =============================================================================

export interface WorkspaceErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  workspaceId?: string
  path?: string
}

export class WorkspaceError extends FabAgentError {
  public readonly workspaceId?: string
  public readonly path?: string

  constructor(message: string, options: WorkspaceErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.WORKSPACE_ERROR,
      statusCode: options.statusCode,
      details: {
        ...options.details,
        workspaceId: options.workspaceId,
        path: options.path,
      },
      cause: options.cause,
    })
    this.workspaceId = options.workspaceId
    this.path = options.path
  }

  static loadFailed(workspaceId: string, cause?: Error): WorkspaceError {
    return new WorkspaceError(`Failed to load workspace '${workspaceId}'`, {
      code: ErrorCode.WORKSPACE_LOAD_FAILED,
      workspaceId,
      cause,
    })
  }

  static notFound(workspaceId: string): WorkspaceError {
    return new WorkspaceError(`Workspace '${workspaceId}' not found`, {
      code: ErrorCode.WORKSPACE_NOT_FOUND,
      workspaceId,
    })
  }

  static isolationViolated(workspaceId: string, attemptedPath: string): WorkspaceError {
    return new WorkspaceError(
      `Workspace isolation violated: attempted access to '${attemptedPath}'`,
      {
        code: ErrorCode.WORKSPACE_ISOLATION_VIOLATED,
        workspaceId,
        path: attemptedPath,
      }
    )
  }

  static permissionDenied(workspaceId: string, path: string, action: string): WorkspaceError {
    return new WorkspaceError(
      `Permission denied: cannot ${action} '${path}' in workspace '${workspaceId}'`,
      {
        code: ErrorCode.WORKSPACE_PERMISSION_DENIED,
        workspaceId,
        path,
        details: { action },
      }
    )
  }
}

// =============================================================================
// Validation Error
// =============================================================================

export interface ValidationIssue {
  field: string
  message: string
  code: string
  value?: unknown
}

export interface ValidationErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  issues?: ValidationIssue[]
}

export class ValidationError extends FabAgentError {
  public readonly issues: ValidationIssue[]

  constructor(message: string, options: ValidationErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.VALIDATION_ERROR,
      statusCode: options.statusCode ?? 400,
      details: {
        ...options.details,
        issues: options.issues,
      },
      cause: options.cause,
    })
    this.issues = options.issues ?? []
  }

  static requiredField(field: string): ValidationError {
    return new ValidationError(`Required field '${field}' is missing`, {
      code: ErrorCode.VALIDATION_REQUIRED_FIELD,
      issues: [{ field, message: 'This field is required', code: 'required' }],
    })
  }

  static invalidType(field: string, expectedType: string, actualType: string): ValidationError {
    return new ValidationError(
      `Field '${field}' expected type '${expectedType}' but got '${actualType}'`,
      {
        code: ErrorCode.VALIDATION_INVALID_TYPE,
        issues: [
          {
            field,
            message: `Expected ${expectedType}, got ${actualType}`,
            code: 'invalid_type',
          },
        ],
      }
    )
  }

  static invalidFormat(field: string, format: string, value?: unknown): ValidationError {
    return new ValidationError(`Field '${field}' has invalid format (expected: ${format})`, {
      code: ErrorCode.VALIDATION_INVALID_FORMAT,
      issues: [
        {
          field,
          message: `Invalid format, expected ${format}`,
          code: 'invalid_format',
          value,
        },
      ],
    })
  }

  static outOfRange(field: string, min?: number, max?: number, value?: number): ValidationError {
    const rangeStr = min !== undefined && max !== undefined
      ? `between ${min} and ${max}`
      : min !== undefined
        ? `at least ${min}`
        : `at most ${max}`

    return new ValidationError(`Field '${field}' value is out of range (must be ${rangeStr})`, {
      code: ErrorCode.VALIDATION_OUT_OF_RANGE,
      issues: [
        {
          field,
          message: `Value must be ${rangeStr}`,
          code: 'out_of_range',
          value,
        },
      ],
      details: { min, max, value },
    })
  }

  static schemaFailed(issues: ValidationIssue[]): ValidationError {
    const fieldList = issues.map((i) => i.field).join(', ')
    return new ValidationError(`Schema validation failed for fields: ${fieldList}`, {
      code: ErrorCode.VALIDATION_SCHEMA_FAILED,
      issues,
    })
  }
}

// =============================================================================
// Configuration Error
// =============================================================================

export interface ConfigurationErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  configKey?: string
  envVar?: string
}

export class ConfigurationError extends FabAgentError {
  public readonly configKey?: string
  public readonly envVar?: string

  constructor(message: string, options: ConfigurationErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.CONFIGURATION_ERROR,
      statusCode: options.statusCode ?? 500,
      details: {
        ...options.details,
        configKey: options.configKey,
        envVar: options.envVar,
      },
      cause: options.cause,
    })
    this.configKey = options.configKey
    this.envVar = options.envVar
  }

  static missing(configKey: string): ConfigurationError {
    return new ConfigurationError(`Required configuration '${configKey}' is missing`, {
      code: ErrorCode.CONFIGURATION_MISSING,
      configKey,
    })
  }

  static invalid(configKey: string, reason: string): ConfigurationError {
    return new ConfigurationError(`Invalid configuration '${configKey}': ${reason}`, {
      code: ErrorCode.CONFIGURATION_INVALID,
      configKey,
    })
  }

  static envMissing(envVar: string): ConfigurationError {
    return new ConfigurationError(`Required environment variable '${envVar}' is not set`, {
      code: ErrorCode.CONFIGURATION_ENV_MISSING,
      envVar,
    })
  }
}

// =============================================================================
// Timeout Error
// =============================================================================

export interface TimeoutErrorOptions {
  code?: ErrorCodeType
  statusCode?: number
  details?: Record<string, unknown>
  cause?: Error
  operation?: string
  timeoutMs?: number
}

export class TimeoutError extends FabAgentError {
  public readonly operation?: string
  public readonly timeoutMs?: number

  constructor(message: string, options: TimeoutErrorOptions = {}) {
    super(message, {
      code: options.code ?? ErrorCode.TIMEOUT_ERROR,
      statusCode: options.statusCode ?? 408,
      details: {
        ...options.details,
        operation: options.operation,
        timeoutMs: options.timeoutMs,
      },
      cause: options.cause,
    })
    this.operation = options.operation
    this.timeoutMs = options.timeoutMs
  }

  static operation(operation: string, timeoutMs: number): TimeoutError {
    return new TimeoutError(`Operation '${operation}' timed out after ${timeoutMs}ms`, {
      code: ErrorCode.TIMEOUT_OPERATION,
      operation,
      timeoutMs,
    })
  }

  static connection(target: string, timeoutMs: number): TimeoutError {
    return new TimeoutError(`Connection to '${target}' timed out after ${timeoutMs}ms`, {
      code: ErrorCode.TIMEOUT_CONNECTION,
      operation: `connect:${target}`,
      timeoutMs,
    })
  }

  static request(url: string, timeoutMs: number): TimeoutError {
    return new TimeoutError(`Request to '${url}' timed out after ${timeoutMs}ms`, {
      code: ErrorCode.TIMEOUT_REQUEST,
      operation: `request:${url}`,
      timeoutMs,
    })
  }
}

// =============================================================================
// Utility Functions
// =============================================================================

/**
 * Determines if an error is retryable based on its error code.
 */
export function isRetryable(error: unknown): boolean {
  if (error instanceof FabAgentError) {
    return retryableErrorCodes.has(error.code)
  }

  // Check for common retryable network errors
  if (error instanceof Error) {
    const message = error.message.toLowerCase()
    return (
      message.includes('econnreset') ||
      message.includes('econnrefused') ||
      message.includes('etimedout') ||
      message.includes('socket hang up') ||
      message.includes('network error')
    )
  }

  return false
}

/**
 * Gets the HTTP status code for an error.
 */
export function toHttpStatus(error: unknown): number {
  if (error instanceof FabAgentError) {
    return error.statusCode
  }

  // Map common error types
  if (error instanceof TypeError || error instanceof RangeError) {
    return 400
  }

  if (error instanceof SyntaxError) {
    return 400
  }

  return 500
}

/**
 * Wraps an unknown error into a FabAgentError with additional context.
 */
export function wrapError(
  error: unknown,
  context: {
    code?: ErrorCodeType
    message?: string
    details?: Record<string, unknown>
  } = {}
): FabAgentError {
  // Already a FabAgentError - optionally add context
  if (error instanceof FabAgentError) {
    if (!context.message && !context.details) {
      return error
    }
    return new FabAgentError(context.message ?? error.message, {
      code: context.code ?? error.code,
      statusCode: error.statusCode,
      details: {
        ...error.details,
        ...context.details,
      },
      cause: error,
    })
  }

  // Standard Error
  if (error instanceof Error) {
    return new FabAgentError(context.message ?? error.message, {
      code: context.code ?? ErrorCode.AGENT_ERROR,
      details: {
        ...context.details,
        originalName: error.name,
      },
      cause: error,
    })
  }

  // Unknown error type
  const errorMessage = context.message ?? (typeof error === 'string' ? error : 'Unknown error occurred')
  return new FabAgentError(errorMessage, {
    code: context.code ?? ErrorCode.AGENT_ERROR,
    details: {
      ...context.details,
      originalError: error,
    },
  })
}

/**
 * Type guard to check if an error is a FabAgentError.
 */
export function isFabAgentError(error: unknown): error is FabAgentError {
  return error instanceof FabAgentError
}

/**
 * Type guard to check if an error has a specific error code.
 */
export function hasErrorCode<T extends ErrorCodeType>(
  error: unknown,
  code: T
): error is FabAgentError & { code: T } {
  return error instanceof FabAgentError && error.code === code
}

/**
 * Creates a function that wraps errors with consistent context.
 */
export function createErrorWrapper(
  defaultCode: ErrorCodeType,
  defaultContext: string
): (error: unknown, additionalContext?: string) => FabAgentError {
  return (error: unknown, additionalContext?: string) => {
    const context = additionalContext ? `${defaultContext}: ${additionalContext}` : defaultContext
    return wrapError(error, {
      code: defaultCode,
      message: context,
    })
  }
}

/**
 * Extracts a retry delay from an error if available.
 * Returns undefined if no retry information is available.
 */
export function getRetryDelay(error: unknown): number | undefined {
  if (error instanceof ProviderError && error.retryAfter) {
    return error.retryAfter * 1000 // Convert to milliseconds
  }

  if (error instanceof FabAgentError && error.details?.retryAfter) {
    const retryAfter = error.details.retryAfter
    if (typeof retryAfter === 'number') {
      return retryAfter * 1000
    }
  }

  return undefined
}

/**
 * Creates a standardized error response for API endpoints.
 */
export function createErrorResponse(error: unknown): {
  success: false
  error: {
    code: string
    message: string
    details?: Record<string, unknown>
  }
  statusCode: number
} {
  if (error instanceof FabAgentError) {
    return {
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
      statusCode: error.statusCode,
    }
  }

  const wrapped = wrapError(error)
  return {
    success: false,
    error: {
      code: wrapped.code,
      message: wrapped.message,
      details: wrapped.details,
    },
    statusCode: wrapped.statusCode,
  }
}
