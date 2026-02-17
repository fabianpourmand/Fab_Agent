/**
 * Dependency Injection Container
 *
 * Central hub for all dependency management using tsyringe.
 * Supports multiple providers, channels, tools, and scoped containers
 * for workspace isolation.
 */

import 'reflect-metadata'
import { container, DependencyContainer, InjectionToken } from 'tsyringe'

// ============================================================================
// Injection Tokens
// ============================================================================

/**
 * Token for AI provider implementations (Claude, OpenAI, etc.)
 */
export const PROVIDER_TOKEN: InjectionToken<IProvider> = Symbol('Provider')

/**
 * Token for communication channel implementations (Telegram, Web, Slack, etc.)
 */
export const CHANNEL_TOKEN: InjectionToken<IChannel> = Symbol('Channel')

/**
 * Token for memory store implementations
 */
export const MEMORY_TOKEN: InjectionToken<IMemory> = Symbol('Memory')

/**
 * Token for tool implementations
 */
export const TOOL_TOKEN: InjectionToken<ITool> = Symbol('Tool')

/**
 * Token for security service implementations
 */
export const SECURITY_TOKEN: InjectionToken<ISecurity> = Symbol('Security')

/**
 * Token for agent implementations
 */
export const AGENT_TOKEN: InjectionToken<IAgent> = Symbol('Agent')

/**
 * Token for scheduler implementations
 */
export const SCHEDULER_TOKEN: InjectionToken<IScheduler> = Symbol('Scheduler')

/**
 * Token for workspace implementations
 */
export const WORKSPACE_TOKEN: InjectionToken<IWorkspace> = Symbol('Workspace')

/**
 * Token for logger implementations
 */
export const LOGGER_TOKEN: InjectionToken<ILogger> = Symbol('Logger')

/**
 * Token for configuration
 */
export const CONFIG_TOKEN: InjectionToken<IConfig> = Symbol('Config')

/**
 * Token for event bus
 */
export const EVENT_BUS_TOKEN: InjectionToken<IEventBus> = Symbol('EventBus')

// ============================================================================
// Core Interfaces
// ============================================================================

/**
 * Lifecycle interface for components that need initialization and cleanup
 */
export interface ILifecycle {
  /**
   * Initialize the component
   */
  initialize(): Promise<void>

  /**
   * Shutdown the component gracefully
   */
  shutdown(): Promise<void>

  /**
   * Check if the component is initialized
   */
  isInitialized(): boolean
}

/**
 * Base interface for all injectable services
 */
export interface IService {
  /**
   * Unique identifier for the service
   */
  readonly id: string

  /**
   * Human-readable name
   */
  readonly name: string
}

/**
 * AI Provider interface
 */
export interface IProvider extends IService, ILifecycle {
  /**
   * Provider type (e.g., 'claude', 'openai', 'anthropic')
   */
  readonly type: string

  /**
   * Generate a completion
   */
  complete(prompt: string, options?: ProviderOptions): Promise<ProviderResponse>

  /**
   * Stream a completion
   */
  stream(prompt: string, options?: ProviderOptions): AsyncIterable<ProviderChunk>

  /**
   * Check if provider is available
   */
  isAvailable(): Promise<boolean>
}

export interface ProviderOptions {
  model?: string
  maxTokens?: number
  temperature?: number
  systemPrompt?: string
  tools?: ITool[]
  metadata?: Record<string, unknown>
}

export interface ProviderResponse {
  content: string
  usage?: {
    inputTokens: number
    outputTokens: number
  }
  metadata?: Record<string, unknown>
}

export interface ProviderChunk {
  content: string
  done: boolean
  metadata?: Record<string, unknown>
}

/**
 * Communication Channel interface
 */
export interface IChannel extends IService, ILifecycle {
  /**
   * Channel type (e.g., 'telegram', 'web', 'slack', 'email', 'voice')
   */
  readonly type: string

  /**
   * Start listening for messages
   */
  listen(): Promise<void>

  /**
   * Stop listening
   */
  stop(): Promise<void>

  /**
   * Send a message
   */
  send(message: ChannelMessage): Promise<void>

  /**
   * Register message handler
   */
  onMessage(handler: MessageHandler): void
}

export interface ChannelMessage {
  content: string
  recipient: string
  metadata?: Record<string, unknown>
}

export type MessageHandler = (message: IncomingMessage) => Promise<void>

export interface IncomingMessage {
  id: string
  content: string
  sender: string
  channel: string
  timestamp: Date
  metadata?: Record<string, unknown>
}

/**
 * Memory interface
 */
export interface IMemory extends IService, ILifecycle {
  /**
   * Memory type (e.g., 'redis', 'postgres', 'sqlite', 'in-memory')
   */
  readonly type: string

  /**
   * Store a value
   */
  set(key: string, value: unknown, options?: MemoryOptions): Promise<void>

  /**
   * Retrieve a value
   */
  get<T = unknown>(key: string): Promise<T | null>

  /**
   * Delete a value
   */
  delete(key: string): Promise<boolean>

  /**
   * Check if key exists
   */
  exists(key: string): Promise<boolean>

  /**
   * Search memory
   */
  search(query: MemoryQuery): Promise<MemorySearchResult[]>

  /**
   * Clear all memory
   */
  clear(): Promise<void>
}

export interface MemoryOptions {
  ttl?: number
  namespace?: string
  tags?: string[]
}

export interface MemoryQuery {
  text?: string
  namespace?: string
  tags?: string[]
  limit?: number
  offset?: number
}

export interface MemorySearchResult {
  key: string
  value: unknown
  score?: number
  metadata?: Record<string, unknown>
}

/**
 * Tool interface
 */
export interface ITool extends IService {
  /**
   * Tool type/category
   */
  readonly type: string

  /**
   * Tool description for AI
   */
  readonly description: string

  /**
   * Tool input schema (JSON Schema)
   */
  readonly inputSchema: Record<string, unknown>

  /**
   * Execute the tool
   */
  execute(input: unknown): Promise<ToolResult>

  /**
   * Validate input
   */
  validate(input: unknown): Promise<boolean>
}

export interface ToolResult {
  success: boolean
  output?: unknown
  error?: string
  metadata?: Record<string, unknown>
}

/**
 * Security service interface
 */
export interface ISecurity extends IService, ILifecycle {
  /**
   * Validate a request
   */
  validateRequest(request: SecurityRequest): Promise<SecurityValidation>

  /**
   * Check user permissions
   */
  checkPermission(userId: string, action: string, resource?: string): Promise<boolean>

  /**
   * Encrypt data
   */
  encrypt(data: string): Promise<string>

  /**
   * Decrypt data
   */
  decrypt(encrypted: string): Promise<string>

  /**
   * Generate secure token
   */
  generateToken(payload: Record<string, unknown>, options?: TokenOptions): Promise<string>

  /**
   * Verify token
   */
  verifyToken(token: string): Promise<TokenPayload | null>
}

export interface SecurityRequest {
  userId?: string
  action: string
  resource?: string
  metadata?: Record<string, unknown>
}

export interface SecurityValidation {
  valid: boolean
  reason?: string
  warnings?: string[]
}

export interface TokenOptions {
  expiresIn?: number
  audience?: string
  issuer?: string
}

export interface TokenPayload {
  sub: string
  exp: number
  iat: number
  [key: string]: unknown
}

/**
 * Agent interface
 */
export interface IAgent extends IService, ILifecycle {
  /**
   * Agent type/role
   */
  readonly type: string

  /**
   * Process a message
   */
  process(message: AgentMessage): Promise<AgentResponse>

  /**
   * Get agent status
   */
  getStatus(): AgentStatus
}

export interface AgentMessage {
  content: string
  context?: Record<string, unknown>
  conversationId?: string
  userId?: string
}

export interface AgentResponse {
  content: string
  actions?: AgentAction[]
  metadata?: Record<string, unknown>
}

export interface AgentAction {
  type: string
  tool?: string
  input?: unknown
  output?: unknown
}

export interface AgentStatus {
  state: 'idle' | 'processing' | 'error'
  currentTask?: string
  lastActivity?: Date
}

/**
 * Scheduler interface
 */
export interface IScheduler extends IService, ILifecycle {
  /**
   * Schedule a job
   */
  schedule(job: ScheduledJob): Promise<string>

  /**
   * Cancel a job
   */
  cancel(jobId: string): Promise<boolean>

  /**
   * Get job status
   */
  getJob(jobId: string): Promise<ScheduledJob | null>

  /**
   * List all jobs
   */
  listJobs(filter?: JobFilter): Promise<ScheduledJob[]>

  /**
   * Pause a job
   */
  pause(jobId: string): Promise<boolean>

  /**
   * Resume a job
   */
  resume(jobId: string): Promise<boolean>
}

export interface ScheduledJob {
  id?: string
  name: string
  cron?: string
  interval?: number
  runAt?: Date
  handler: string
  data?: unknown
  status?: 'pending' | 'running' | 'paused' | 'completed' | 'failed'
  lastRun?: Date
  nextRun?: Date
}

export interface JobFilter {
  status?: ScheduledJob['status']
  name?: string
  limit?: number
}

/**
 * Workspace interface
 */
export interface IWorkspace extends IService, ILifecycle {
  /**
   * Workspace ID
   */
  readonly workspaceId: string

  /**
   * Get scoped container for this workspace
   */
  getContainer(): DependencyContainer

  /**
   * Get workspace configuration
   */
  getConfig(): WorkspaceConfig

  /**
   * Update workspace configuration
   */
  updateConfig(config: Partial<WorkspaceConfig>): Promise<void>
}

export interface WorkspaceConfig {
  name: string
  description?: string
  providers?: string[]
  channels?: string[]
  tools?: string[]
  settings?: Record<string, unknown>
}

/**
 * Logger interface
 */
export interface ILogger {
  debug(message: string, meta?: Record<string, unknown>): void
  info(message: string, meta?: Record<string, unknown>): void
  warn(message: string, meta?: Record<string, unknown>): void
  error(message: string, meta?: Record<string, unknown>): void
  child(bindings: Record<string, unknown>): ILogger
}

/**
 * Configuration interface
 */
export interface IConfig {
  get<T>(key: string): T | undefined
  get<T>(key: string, defaultValue: T): T
  set(key: string, value: unknown): void
  has(key: string): boolean
  getAll(): Record<string, unknown>
}

/**
 * Event bus interface
 */
export interface IEventBus {
  emit(event: string, data?: unknown): void
  on(event: string, handler: EventHandler): () => void
  once(event: string, handler: EventHandler): () => void
  off(event: string, handler: EventHandler): void
}

export type EventHandler = (data: unknown) => void | Promise<void>

// ============================================================================
// Container Registry
// ============================================================================

/**
 * Registry for managing multiple implementations of the same token
 */
class MultiRegistry<T extends IService> {
  private implementations = new Map<string, T>()
  private defaultId: string | null = null

  register(implementation: T, isDefault = false): void {
    this.implementations.set(implementation.id, implementation)
    if (isDefault || this.implementations.size === 1) {
      this.defaultId = implementation.id
    }
  }

  unregister(id: string): boolean {
    const deleted = this.implementations.delete(id)
    if (deleted && this.defaultId === id) {
      const keys = Array.from(this.implementations.keys())
      this.defaultId = keys.length > 0 ? keys[0] : null
    }
    return deleted
  }

  get(id?: string): T | undefined {
    if (id) {
      return this.implementations.get(id)
    }
    return this.defaultId ? this.implementations.get(this.defaultId) : undefined
  }

  getAll(): T[] {
    return Array.from(this.implementations.values())
  }

  has(id: string): boolean {
    return this.implementations.has(id)
  }

  setDefault(id: string): boolean {
    if (this.implementations.has(id)) {
      this.defaultId = id
      return true
    }
    return false
  }

  getDefault(): T | undefined {
    return this.defaultId ? this.implementations.get(this.defaultId) : undefined
  }

  clear(): void {
    this.implementations.clear()
    this.defaultId = null
  }

  get size(): number {
    return this.implementations.size
  }
}

// ============================================================================
// Container Manager
// ============================================================================

/**
 * Container state
 */
interface ContainerState {
  initialized: boolean
  providers: MultiRegistry<IProvider>
  channels: MultiRegistry<IChannel>
  memories: MultiRegistry<IMemory>
  tools: MultiRegistry<ITool>
  securities: MultiRegistry<ISecurity>
  agents: MultiRegistry<IAgent>
  schedulers: MultiRegistry<IScheduler>
  workspaces: Map<string, IWorkspace>
  scopedContainers: Map<string, DependencyContainer>
}

/**
 * Global container state
 */
const state: ContainerState = {
  initialized: false,
  providers: new MultiRegistry<IProvider>(),
  channels: new MultiRegistry<IChannel>(),
  memories: new MultiRegistry<IMemory>(),
  tools: new MultiRegistry<ITool>(),
  securities: new MultiRegistry<ISecurity>(),
  agents: new MultiRegistry<IAgent>(),
  schedulers: new MultiRegistry<IScheduler>(),
  workspaces: new Map(),
  scopedContainers: new Map()
}

/**
 * Get the root container
 */
export function getContainer(): DependencyContainer {
  return container
}

/**
 * Setup the container with default registrations
 */
export async function setupContainer(options?: ContainerSetupOptions): Promise<void> {
  if (state.initialized) {
    throw new Error('Container already initialized. Call resetContainer() first.')
  }

  // Register the container itself
  container.register('Container', { useValue: container })

  // Register config if provided
  if (options?.config) {
    container.register(CONFIG_TOKEN, { useValue: options.config })
  }

  // Register logger if provided
  if (options?.logger) {
    container.register(LOGGER_TOKEN, { useValue: options.logger })
  }

  // Register event bus if provided
  if (options?.eventBus) {
    container.register(EVENT_BUS_TOKEN, { useValue: options.eventBus })
  }

  // Register default implementations
  if (options?.providers) {
    for (let i = 0; i < options.providers.length; i++) {
      registerProvider(options.providers[i], i === 0)
    }
  }

  if (options?.channels) {
    for (let i = 0; i < options.channels.length; i++) {
      registerChannel(options.channels[i], i === 0)
    }
  }

  if (options?.memories) {
    for (let i = 0; i < options.memories.length; i++) {
      registerMemory(options.memories[i], i === 0)
    }
  }

  if (options?.tools) {
    for (const tool of options.tools) {
      registerTool(tool)
    }
  }

  if (options?.securities) {
    for (let i = 0; i < options.securities.length; i++) {
      registerSecurity(options.securities[i], i === 0)
    }
  }

  if (options?.agents) {
    for (let i = 0; i < options.agents.length; i++) {
      registerAgent(options.agents[i], i === 0)
    }
  }

  if (options?.schedulers) {
    for (let i = 0; i < options.schedulers.length; i++) {
      registerScheduler(options.schedulers[i], i === 0)
    }
  }

  state.initialized = true

  // Initialize all registered components if autoInitialize is true
  if (options?.autoInitialize !== false) {
    await initializeAll()
  }
}

export interface ContainerSetupOptions {
  config?: IConfig
  logger?: ILogger
  eventBus?: IEventBus
  providers?: IProvider[]
  channels?: IChannel[]
  memories?: IMemory[]
  tools?: ITool[]
  securities?: ISecurity[]
  agents?: IAgent[]
  schedulers?: IScheduler[]
  autoInitialize?: boolean
}

// ============================================================================
// Registration Functions
// ============================================================================

/**
 * Register a provider
 */
export function registerProvider(provider: IProvider, isDefault = false): void {
  state.providers.register(provider, isDefault)
  container.register<IProvider>(PROVIDER_TOKEN, {
    useFactory: (_c: DependencyContainer) => provider
  })
}

/**
 * Register a channel
 */
export function registerChannel(channel: IChannel, isDefault = false): void {
  state.channels.register(channel, isDefault)
  container.register<IChannel>(CHANNEL_TOKEN, {
    useFactory: (_c: DependencyContainer) => channel
  })
}

/**
 * Register a memory store
 */
export function registerMemory(memory: IMemory, isDefault = false): void {
  state.memories.register(memory, isDefault)
  container.register<IMemory>(MEMORY_TOKEN, {
    useFactory: (_c: DependencyContainer) => memory
  })
}

/**
 * Register a tool
 */
export function registerTool(tool: ITool): void {
  state.tools.register(tool)
  container.register<ITool>(TOOL_TOKEN, {
    useFactory: (_c: DependencyContainer) => tool
  })
}

/**
 * Register a security service
 */
export function registerSecurity(security: ISecurity, isDefault = false): void {
  state.securities.register(security, isDefault)
  container.register<ISecurity>(SECURITY_TOKEN, {
    useFactory: (_c: DependencyContainer) => security
  })
}

/**
 * Register an agent
 */
export function registerAgent(agent: IAgent, isDefault = false): void {
  state.agents.register(agent, isDefault)
  container.register<IAgent>(AGENT_TOKEN, {
    useFactory: (_c: DependencyContainer) => agent
  })
}

/**
 * Register a scheduler
 */
export function registerScheduler(scheduler: IScheduler, isDefault = false): void {
  state.schedulers.register(scheduler, isDefault)
  container.register<IScheduler>(SCHEDULER_TOKEN, {
    useFactory: (_c: DependencyContainer) => scheduler
  })
}

/**
 * Register a workspace
 */
export function registerWorkspace(workspace: IWorkspace): void {
  state.workspaces.set(workspace.workspaceId, workspace)
  container.register<IWorkspace>(WORKSPACE_TOKEN, {
    useFactory: (_c: DependencyContainer) => workspace
  })
}

// ============================================================================
// Retrieval Functions
// ============================================================================

/**
 * Get a provider by ID or the default provider
 */
export function getProvider(id?: string): IProvider | undefined {
  return state.providers.get(id)
}

/**
 * Get all registered providers
 */
export function getAllProviders(): IProvider[] {
  return state.providers.getAll()
}

/**
 * Get a channel by ID or the default channel
 */
export function getChannel(id?: string): IChannel | undefined {
  return state.channels.get(id)
}

/**
 * Get all registered channels
 */
export function getAllChannels(): IChannel[] {
  return state.channels.getAll()
}

/**
 * Get a memory store by ID or the default memory
 */
export function getMemory(id?: string): IMemory | undefined {
  return state.memories.get(id)
}

/**
 * Get all registered memory stores
 */
export function getAllMemories(): IMemory[] {
  return state.memories.getAll()
}

/**
 * Get a tool by ID
 */
export function getTool(id: string): ITool | undefined {
  return state.tools.get(id)
}

/**
 * Get all registered tools
 */
export function getAllTools(): ITool[] {
  return state.tools.getAll()
}

/**
 * Get a security service by ID or the default security
 */
export function getSecurity(id?: string): ISecurity | undefined {
  return state.securities.get(id)
}

/**
 * Get all registered security services
 */
export function getAllSecurities(): ISecurity[] {
  return state.securities.getAll()
}

/**
 * Get an agent by ID or the default agent
 */
export function getAgent(id?: string): IAgent | undefined {
  return state.agents.get(id)
}

/**
 * Get all registered agents
 */
export function getAllAgents(): IAgent[] {
  return state.agents.getAll()
}

/**
 * Get a scheduler by ID or the default scheduler
 */
export function getScheduler(id?: string): IScheduler | undefined {
  return state.schedulers.get(id)
}

/**
 * Get all registered schedulers
 */
export function getAllSchedulers(): IScheduler[] {
  return state.schedulers.getAll()
}

/**
 * Get a workspace by ID
 */
export function getWorkspace(workspaceId: string): IWorkspace | undefined {
  return state.workspaces.get(workspaceId)
}

/**
 * Get all registered workspaces
 */
export function getAllWorkspaces(): IWorkspace[] {
  return Array.from(state.workspaces.values())
}

/**
 * Get the logger from the container
 */
export function getLogger(): ILogger | undefined {
  try {
    return container.resolve<ILogger>(LOGGER_TOKEN)
  } catch {
    return undefined
  }
}

/**
 * Get the config from the container
 */
export function getConfig(): IConfig | undefined {
  try {
    return container.resolve<IConfig>(CONFIG_TOKEN)
  } catch {
    return undefined
  }
}

/**
 * Get the event bus from the container
 */
export function getEventBus(): IEventBus | undefined {
  try {
    return container.resolve<IEventBus>(EVENT_BUS_TOKEN)
  } catch {
    return undefined
  }
}

// ============================================================================
// Scoped Containers
// ============================================================================

/**
 * Create a scoped container for workspace isolation
 */
export function createScopedContainer(scopeId: string): DependencyContainer {
  const existing = state.scopedContainers.get(scopeId)
  if (existing) {
    return existing
  }

  const scopedContainer = container.createChildContainer()
  state.scopedContainers.set(scopeId, scopedContainer)

  return scopedContainer
}

/**
 * Get an existing scoped container
 */
export function getScopedContainer(scopeId: string): DependencyContainer | undefined {
  return state.scopedContainers.get(scopeId)
}

/**
 * Dispose a scoped container
 */
export async function disposeScopedContainer(scopeId: string): Promise<boolean> {
  const scopedContainer = state.scopedContainers.get(scopeId)
  if (!scopedContainer) {
    return false
  }

  // Dispose the container (tsyringe handles this)
  scopedContainer.clearInstances()
  state.scopedContainers.delete(scopeId)

  return true
}

/**
 * Create a workspace-scoped container with isolated dependencies
 */
export function createWorkspaceContainer(workspace: IWorkspace): DependencyContainer {
  const scopedContainer = createScopedContainer(workspace.workspaceId)

  // Register workspace-specific overrides
  scopedContainer.register<IWorkspace>(WORKSPACE_TOKEN, {
    useFactory: (_c: DependencyContainer) => workspace
  })

  // Create child logger for workspace if logger exists
  const logger = getLogger()
  if (logger) {
    const workspaceLogger = logger.child({ workspace: workspace.workspaceId })
    scopedContainer.register<ILogger>(LOGGER_TOKEN, {
      useFactory: (_c: DependencyContainer) => workspaceLogger
    })
  }

  return scopedContainer
}

// ============================================================================
// Lifecycle Management
// ============================================================================

/**
 * Initialize all registered components
 */
export async function initializeAll(): Promise<void> {
  const initPromises: Promise<void>[] = []

  // Initialize providers
  for (const provider of state.providers.getAll()) {
    if (!provider.isInitialized()) {
      initPromises.push(provider.initialize())
    }
  }

  // Initialize channels
  for (const channel of state.channels.getAll()) {
    if (!channel.isInitialized()) {
      initPromises.push(channel.initialize())
    }
  }

  // Initialize memories
  for (const memory of state.memories.getAll()) {
    if (!memory.isInitialized()) {
      initPromises.push(memory.initialize())
    }
  }

  // Initialize securities
  for (const security of state.securities.getAll()) {
    if (!security.isInitialized()) {
      initPromises.push(security.initialize())
    }
  }

  // Initialize agents
  for (const agent of state.agents.getAll()) {
    if (!agent.isInitialized()) {
      initPromises.push(agent.initialize())
    }
  }

  // Initialize schedulers
  for (const scheduler of state.schedulers.getAll()) {
    if (!scheduler.isInitialized()) {
      initPromises.push(scheduler.initialize())
    }
  }

  // Initialize workspaces
  const workspaces = Array.from(state.workspaces.values())
  for (const workspace of workspaces) {
    if (!workspace.isInitialized()) {
      initPromises.push(workspace.initialize())
    }
  }

  await Promise.all(initPromises)
}

/**
 * Shutdown all registered components gracefully
 */
export async function shutdownAll(): Promise<void> {
  const shutdownPromises: Promise<void>[] = []

  // Shutdown in reverse order of initialization

  // Shutdown workspaces first
  const workspaces = Array.from(state.workspaces.values())
  for (const workspace of workspaces) {
    if (workspace.isInitialized()) {
      shutdownPromises.push(workspace.shutdown())
    }
  }

  // Shutdown schedulers
  for (const scheduler of state.schedulers.getAll()) {
    if (scheduler.isInitialized()) {
      shutdownPromises.push(scheduler.shutdown())
    }
  }

  // Shutdown agents
  for (const agent of state.agents.getAll()) {
    if (agent.isInitialized()) {
      shutdownPromises.push(agent.shutdown())
    }
  }

  // Shutdown channels
  for (const channel of state.channels.getAll()) {
    if (channel.isInitialized()) {
      shutdownPromises.push(channel.shutdown())
    }
  }

  // Shutdown memories
  for (const memory of state.memories.getAll()) {
    if (memory.isInitialized()) {
      shutdownPromises.push(memory.shutdown())
    }
  }

  // Shutdown securities
  for (const security of state.securities.getAll()) {
    if (security.isInitialized()) {
      shutdownPromises.push(security.shutdown())
    }
  }

  // Shutdown providers last
  for (const provider of state.providers.getAll()) {
    if (provider.isInitialized()) {
      shutdownPromises.push(provider.shutdown())
    }
  }

  await Promise.all(shutdownPromises)
}

/**
 * Reset the container to its initial state
 */
export async function resetContainer(): Promise<void> {
  // Shutdown all components first
  if (state.initialized) {
    await shutdownAll()
  }

  // Clear all scoped containers
  const scopeIds = Array.from(state.scopedContainers.keys())
  for (const scopeId of scopeIds) {
    await disposeScopedContainer(scopeId)
  }

  // Clear all registries
  state.providers.clear()
  state.channels.clear()
  state.memories.clear()
  state.tools.clear()
  state.securities.clear()
  state.agents.clear()
  state.schedulers.clear()
  state.workspaces.clear()

  // Reset the root container
  container.clearInstances()

  state.initialized = false
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Check if the container is initialized
 */
export function isContainerInitialized(): boolean {
  return state.initialized
}

/**
 * Get container statistics
 */
export function getContainerStats(): ContainerStats {
  return {
    initialized: state.initialized,
    providers: state.providers.size,
    channels: state.channels.size,
    memories: state.memories.size,
    tools: state.tools.size,
    securities: state.securities.size,
    agents: state.agents.size,
    schedulers: state.schedulers.size,
    workspaces: state.workspaces.size,
    scopedContainers: state.scopedContainers.size
  }
}

export interface ContainerStats {
  initialized: boolean
  providers: number
  channels: number
  memories: number
  tools: number
  securities: number
  agents: number
  schedulers: number
  workspaces: number
  scopedContainers: number
}

/**
 * Resolve a service from the container by token
 */
export function resolve<T>(token: InjectionToken<T>): T {
  return container.resolve<T>(token)
}

/**
 * Resolve all services registered for a token
 */
export function resolveAll<T>(token: InjectionToken<T>): T[] {
  try {
    return container.resolveAll<T>(token)
  } catch {
    return []
  }
}

/**
 * Check if a token is registered
 */
export function isRegistered<T>(token: InjectionToken<T>): boolean {
  return container.isRegistered(token)
}

// ============================================================================
// Decorators
// ============================================================================

/**
 * Re-export tsyringe decorators for convenience
 */
export { injectable, inject, singleton, autoInjectable } from 'tsyringe'

// ============================================================================
// Type Guards
// ============================================================================

/**
 * Check if a service implements ILifecycle
 */
export function hasLifecycle(service: unknown): service is ILifecycle {
  return (
    typeof service === 'object' &&
    service !== null &&
    'initialize' in service &&
    'shutdown' in service &&
    'isInitialized' in service &&
    typeof (service as ILifecycle).initialize === 'function' &&
    typeof (service as ILifecycle).shutdown === 'function' &&
    typeof (service as ILifecycle).isInitialized === 'function'
  )
}

/**
 * Check if a value is a provider
 */
export function isProvider(value: unknown): value is IProvider {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'complete' in value &&
    'stream' in value &&
    'isAvailable' in value
  )
}

/**
 * Check if a value is a channel
 */
export function isChannel(value: unknown): value is IChannel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'listen' in value &&
    'stop' in value &&
    'send' in value &&
    'onMessage' in value
  )
}

/**
 * Check if a value is a tool
 */
export function isTool(value: unknown): value is ITool {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'description' in value &&
    'inputSchema' in value &&
    'execute' in value &&
    'validate' in value
  )
}
