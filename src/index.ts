/**
 * Fab_agent - AI Agent Framework
 *
 * A TypeScript/Node.js AI agent framework with multi-channel support,
 * hybrid memory, security-first design, and multi-agent orchestration.
 *
 * @module fab_agent
 */

import 'reflect-metadata'

// Version
export const VERSION = '1.0.0'

// =============================================================================
// CORE - DI Container and Lifecycle
// =============================================================================
export {
  // Container setup
  setupContainer,
  resetContainer,
  getContainer,
  initializeAll,
  shutdownAll,
  isContainerInitialized,
  getContainerStats,

  // Registration functions
  registerProvider,
  registerChannel,
  registerMemory,
  registerTool,
  registerSecurity,
  registerAgent,
  registerScheduler,
  registerWorkspace,

  // Retrieval functions
  getProvider,
  getAllProviders,
  getChannel,
  getAllChannels,
  getMemory,
  getTool,
  getAllTools,
  getSecurity,
  getAgent,
  getScheduler,
  getWorkspace,
  getLogger,
  getConfig,
  getEventBus,

  // Scoped containers
  createScopedContainer,
  getScopedContainer,
  disposeScopedContainer,
  createWorkspaceContainer,

  // DI Tokens
  PROVIDER_TOKEN,
  CHANNEL_TOKEN,
  MEMORY_TOKEN,
  TOOL_TOKEN,
  SECURITY_TOKEN,
  AGENT_TOKEN,
  SCHEDULER_TOKEN,
  WORKSPACE_TOKEN,
  LOGGER_TOKEN,
  CONFIG_TOKEN,
  EVENT_BUS_TOKEN,

  // Decorators
  injectable,
  inject,
  singleton,
  autoInjectable,
} from './core/container.js'

// =============================================================================
// CORE - Interfaces (Trait-based contracts)
// =============================================================================
export type {
  // Main interfaces
  IProvider,
  IChannel,
  IMemory,
  ITool,
  ISecurity,
  IAgent,
  IScheduler,
  IWorkspace,

  // Factory & Registry interfaces
  IProviderFactory,
  IToolRegistry,
  IChannelRegistry,
  IMessageBus,

  // Utility interfaces
  IDisposable,
  IEventEmitter,
} from './core/interfaces/index.js'

// Export enums and schemas from interfaces
export {
  // Enums
  AgentStatus,
  ChannelType,
  MemoryType,
  ToolExecutionStatus,
  ApprovalLevel,
  ApprovalStatus,
  HealthStatus,
  ProviderCapability,
  JobStatus,
  ThreatLevel,

  // Zod Schemas (for runtime validation)
  CompletionRequestSchema,
  CompletionResponseSchema,
  StreamChunkSchema,
  ToolSchemaSchema,
  InboundMessageSchema,
  OutboundMessageSchema,
  MemoryEntrySchema,
  SearchQuerySchema,
  SearchResultSchema,
  InjectionScanResultSchema,
  LeakScanResultSchema,
  PendingActionSchema,
  ApprovalResultSchema,
  EncryptedDataSchema,
  ScheduledJobSchema,
  IdentitySchema,
  WorkspaceConfigSchema,
  TaskDefinitionSchema,
  TaskResultSchema,
  ToolResultSchema,
  ValidationResultSchema,
  ExecutionContextSchema,
  HealthCheckResultSchema,
  CompactionResultSchema,
  AgentResponseSchema,
} from './core/interfaces/index.js'

// Export types from interfaces
export type {
  CompletionRequest,
  CompletionResponse,
  StreamChunk,
  ToolSchema,
  HealthCheckResult,
  ChannelConfig,
  InboundMessage,
  OutboundMessage,
  MessageHandler,
  MemoryEntry,
  SearchQuery,
  SearchResult,
  CompactionResult,
  ExecutionContext,
  ToolResult,
  ValidationResult,
  InjectionScanResult,
  LeakScanResult,
  PendingAction,
  ApprovalResult,
  EncryptedData,
  AgentResponse,
  TaskDefinition,
  TaskResult,
  ScheduledJob,
  Identity,
  WorkspaceConfig,

  // Utility types
  Result,
  AsyncResult,
  DeepPartial,
} from './core/interfaces/index.js'

// =============================================================================
// CORE - Message Bus
// =============================================================================
export {
  MessageBus,
  getMessageBus,
  EventTypes,
} from './core/message-bus.js'

// =============================================================================
// CORE - Errors
// =============================================================================
export {
  FabAgentError,
  ProviderError,
  ChannelError,
  MemoryError,
  ToolError,
  SecurityError,
  AgentError,
  SchedulerError,
  WorkspaceError,
  ValidationError,
  ConfigurationError,
  TimeoutError,
  ErrorCode,
  isRetryable,
  toHttpStatus,
  wrapError,
  isFabAgentError,
  hasErrorCode,
  createErrorWrapper,
  getRetryDelay,
  createErrorResponse,
} from './core/errors/index.js'

// =============================================================================
// OBSERVABILITY - Logging
// =============================================================================
export {
  getRootLogger,
  getLoggerFactory,
  LoggerFactory,
  logDuration,
  logDurationSync,
  logError,
  redact,
  redactObject,
  createProviderLogger,
  createChannelLogger,
  createToolLogger,
  createAgentLogger,
  createSecurityLogger,
  createRequestLogger,
  registerLogger,
  LOGGER_CONFIG_TOKEN,
} from './observability/logger.js'

export type {
  Logger,
  LogContext,
  LoggerConfig,
} from './observability/logger.js'

// =============================================================================
// SECURITY (when available)
// =============================================================================
export * from './security/index.js'

// =============================================================================
// CHANNELS - Primary (Phase 5)
// =============================================================================
export { WebChannel } from './channels/web/index.js'
export type { WebChannelOptions, WebClient, SSEEvent, WebSocketMessage } from './channels/web/index.js'

export { TelegramChannel } from './channels/telegram/index.js'
export type { TelegramChannelOptions, TelegramSession, PairingState } from './channels/telegram/index.js'

export { SlackChannel } from './channels/slack/index.js'
export type { SlackChannelOptions, SlackSession } from './channels/slack/index.js'

export { EmailChannel } from './channels/email/index.js'
export type { EmailChannelOptions, EmailSession } from './channels/email/index.js'

export { VoiceChannel } from './channels/voice/index.js'
export type { VoiceChannelOptions, VoiceState } from './channels/voice/index.js'

// =============================================================================
// TOOLS (Phase 6)
// =============================================================================
export * from './tools/index.js'

// =============================================================================
// SCHEDULER (Phase 7)
// =============================================================================
export {
  SchedulerService,
  HeartbeatService,
  WebhookHandler,
  getHeartbeatService,
  getWebhookHandler,
  parseCron,
  nextCronDate,
  isValidCron,
  describeCron,
} from './scheduler/index.js'

export type {
  ParsedCron,
  HeartbeatHandler,
  HeartbeatConfig,
  WebhookJobHandler,
  WebhookRegistration,
  JobHandlerFn,
} from './scheduler/index.js'

// =============================================================================
// AGENTS (Phase 7)
// =============================================================================
export {
  AgentOrchestrator,
  createOrchestrator,
  AgentPool,
  createAgentPool,
} from './agents/index.js'

export type {
  OrchestratorConfig,
  PooledAgent,
  SpawnConfig,
  BackgroundTask,
} from './agents/index.js'
