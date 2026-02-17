/**
 * Core Module
 *
 * Re-exports all core functionality including:
 * - Dependency Injection Container
 * - Injection Tokens
 * - Core Interfaces
 * - Lifecycle Management
 * - Type Guards
 */

// ============================================================================
// Container Exports
// ============================================================================

export {
  // Injection Tokens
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

  // Core Interfaces
  type ILifecycle,
  type IService,
  type IProvider,
  type IChannel,
  type IMemory,
  type ITool,
  type ISecurity,
  type IAgent,
  type IScheduler,
  type IWorkspace,
  type ILogger,
  type IConfig,
  type IEventBus,

  // Provider Types
  type ProviderOptions,
  type ProviderResponse,
  type ProviderChunk,

  // Channel Types
  type ChannelMessage,
  type MessageHandler,
  type IncomingMessage,

  // Memory Types
  type MemoryOptions,
  type MemoryQuery,
  type MemorySearchResult,

  // Tool Types
  type ToolResult,

  // Security Types
  type SecurityRequest,
  type SecurityValidation,
  type TokenOptions,
  type TokenPayload,

  // Agent Types
  type AgentMessage,
  type AgentResponse,
  type AgentAction,
  type AgentStatus,

  // Scheduler Types
  type ScheduledJob,
  type JobFilter,

  // Workspace Types
  type WorkspaceConfig,

  // Event Types
  type EventHandler,

  // Container Setup
  type ContainerSetupOptions,
  type ContainerStats,

  // Container Functions
  getContainer,
  setupContainer,
  resetContainer,
  isContainerInitialized,
  getContainerStats,

  // Registration Functions
  registerProvider,
  registerChannel,
  registerMemory,
  registerTool,
  registerSecurity,
  registerAgent,
  registerScheduler,
  registerWorkspace,

  // Retrieval Functions
  getProvider,
  getAllProviders,
  getChannel,
  getAllChannels,
  getMemory,
  getAllMemories,
  getTool,
  getAllTools,
  getSecurity,
  getAllSecurities,
  getAgent,
  getAllAgents,
  getScheduler,
  getAllSchedulers,
  getWorkspace,
  getAllWorkspaces,
  getLogger,
  getConfig,
  getEventBus,

  // Scoped Containers
  createScopedContainer,
  getScopedContainer,
  disposeScopedContainer,
  createWorkspaceContainer,

  // Lifecycle Management
  initializeAll,
  shutdownAll,

  // Generic Resolution
  resolve,
  resolveAll,
  isRegistered,

  // Decorators
  injectable,
  inject,
  singleton,
  autoInjectable,

  // Type Guards
  hasLifecycle,
  isProvider,
  isChannel,
  isTool
} from './container.js'
