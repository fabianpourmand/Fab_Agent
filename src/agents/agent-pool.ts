/**
 * Agent Pool
 *
 * Manages a pool of AgentOrchestrator instances.
 * Supports spawning named agents, routing tasks to specific agents,
 * and background task execution.
 *
 * Agents in the pool can be:
 *   - Named/persistent: long-lived agents for specific domains
 *   - Ephemeral: created for a single task and auto-terminated
 */

import { randomUUID } from 'crypto'
import { AgentOrchestrator, OrchestratorConfig, createOrchestrator } from './orchestrator.js'
import { IProvider, IToolRegistry } from '../core/interfaces/index.js'
import { AgentError } from '../core/errors/index.js'
import { getRootLogger } from '../observability/logger.js'

// =============================================================================
// TYPES
// =============================================================================

export interface PooledAgent {
  id: string
  name: string
  orchestrator: AgentOrchestrator
  createdAt: Date
  lastActiveAt: Date
  ephemeral: boolean
  taskCount: number
}

export interface SpawnConfig extends OrchestratorConfig {
  /** If true, agent is removed from pool after completing one task */
  ephemeral?: boolean
}

export interface BackgroundTask {
  id: string
  agentId: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  input: string
  output?: string
  error?: string
  createdAt: Date
  completedAt?: Date
}

// =============================================================================
// AGENT POOL
// =============================================================================

export class AgentPool {
  private readonly agents = new Map<string, PooledAgent>()
  private readonly tasks = new Map<string, BackgroundTask>()
  private readonly logger = getRootLogger().child({ component: 'AgentPool' })

  constructor(
    private readonly defaultProvider: IProvider,
    private readonly defaultToolRegistry?: IToolRegistry
  ) {}

  // ===========================================================================
  // Agent Lifecycle
  // ===========================================================================

  /**
   * Spawn a new agent and add it to the pool.
   */
  spawn(config: SpawnConfig = {}): PooledAgent {
    const id = config.id ?? randomUUID()
    const name = config.name ?? `agent-${id.slice(0, 8)}`

    const orchestrator = createOrchestrator(
      this.defaultProvider,
      this.defaultToolRegistry,
      { ...config, id, name }
    )

    const pooled: PooledAgent = {
      id,
      name,
      orchestrator,
      createdAt: new Date(),
      lastActiveAt: new Date(),
      ephemeral: config.ephemeral ?? false,
      taskCount: 0
    }

    this.agents.set(id, pooled)
    this.logger.info({ agentId: id, name, ephemeral: pooled.ephemeral }, 'Agent spawned')
    return pooled
  }

  /**
   * Get an agent from the pool by ID.
   */
  get(agentId: string): PooledAgent | undefined {
    return this.agents.get(agentId)
  }

  /**
   * Terminate an agent and remove it from the pool.
   */
  async terminate(agentId: string): Promise<boolean> {
    const pooled = this.agents.get(agentId)
    if (!pooled) return false

    if (pooled.orchestrator.isInitialized()) {
      await pooled.orchestrator.shutdown()
    }

    this.agents.delete(agentId)
    this.logger.info({ agentId, name: pooled.name }, 'Agent terminated')
    return true
  }

  /**
   * List all agents in the pool.
   */
  list(): PooledAgent[] {
    return Array.from(this.agents.values())
  }

  /**
   * Get pool statistics.
   */
  stats(): { total: number; ephemeral: number; persistent: number; pendingTasks: number } {
    const all = Array.from(this.agents.values())
    const pendingTasks = Array.from(this.tasks.values()).filter(
      (t) => t.status === 'pending' || t.status === 'running'
    ).length

    return {
      total: all.length,
      ephemeral: all.filter((a) => a.ephemeral).length,
      persistent: all.filter((a) => !a.ephemeral).length,
      pendingTasks
    }
  }

  // ===========================================================================
  // Task Delegation
  // ===========================================================================

  /**
   * Route a message to a specific agent and get an immediate response.
   */
  async delegate(
    agentId: string,
    content: string,
    context?: Record<string, unknown>
  ): Promise<string> {
    const pooled = this.agents.get(agentId)
    if (!pooled) throw AgentError.notFound(agentId)

    if (!pooled.orchestrator.isInitialized()) {
      await pooled.orchestrator.initialize()
    }

    pooled.lastActiveAt = new Date()
    pooled.taskCount++

    const response = await pooled.orchestrator.process({
      content,
      context,
      conversationId: randomUUID()
    })

    // Auto-remove ephemeral agents after task
    if (pooled.ephemeral) {
      await this.terminate(agentId)
    }

    return response.content
  }

  /**
   * Submit a task for background execution. Returns a task ID immediately.
   * Poll getTask() or listTasks() to check completion.
   */
  async submitBackground(
    agentId: string,
    content: string,
    context?: Record<string, unknown>
  ): Promise<string> {
    const pooled = this.agents.get(agentId)
    if (!pooled) throw AgentError.notFound(agentId)

    const taskId = randomUUID()
    const task: BackgroundTask = {
      id: taskId,
      agentId,
      status: 'pending',
      input: content,
      createdAt: new Date()
    }

    this.tasks.set(taskId, task)

    // Fire and forget — run in background
    this.runBackground(task, pooled, context).catch((err) => {
      this.logger.error({
        taskId,
        error: err instanceof Error ? err.message : String(err)
      }, 'Background task error')
    })

    return taskId
  }

  /**
   * Get status of a background task.
   */
  getTask(taskId: string): BackgroundTask | undefined {
    return this.tasks.get(taskId)
  }

  /**
   * List background tasks (optionally filtered by agentId or status).
   */
  listTasks(filters?: {
    agentId?: string
    status?: BackgroundTask['status']
  }): BackgroundTask[] {
    let tasks = Array.from(this.tasks.values())
    if (filters?.agentId) tasks = tasks.filter((t) => t.agentId === filters.agentId)
    if (filters?.status) tasks = tasks.filter((t) => t.status === filters.status)
    return tasks
  }

  // ===========================================================================
  // Convenience: Spawn-and-Delegate
  // ===========================================================================

  /**
   * Spawn an ephemeral agent, run one task, return the result.
   * Agent is terminated automatically after.
   */
  async runOnce(
    content: string,
    config: SpawnConfig = {},
    context?: Record<string, unknown>
  ): Promise<string> {
    const pooled = this.spawn({ ...config, ephemeral: true })
    await pooled.orchestrator.initialize()
    return this.delegate(pooled.id, content, context)
  }

  // ===========================================================================
  // Internal
  // ===========================================================================

  private async runBackground(
    task: BackgroundTask,
    pooled: PooledAgent,
    context?: Record<string, unknown>
  ): Promise<void> {
    task.status = 'running'
    pooled.lastActiveAt = new Date()
    pooled.taskCount++

    try {
      if (!pooled.orchestrator.isInitialized()) {
        await pooled.orchestrator.initialize()
      }

      const response = await pooled.orchestrator.process({
        content: task.input,
        context,
        conversationId: task.id
      })

      task.output = response.content
      task.status = 'completed'
      task.completedAt = new Date()
      this.logger.info({ taskId: task.id }, 'Background task completed')
    } catch (err) {
      task.status = 'failed'
      task.error = err instanceof Error ? err.message : String(err)
      task.completedAt = new Date()
      this.logger.error({ taskId: task.id, error: task.error }, 'Background task failed')
    } finally {
      if (pooled.ephemeral) {
        await this.terminate(pooled.id)
      }
    }
  }
}

// =============================================================================
// FACTORY
// =============================================================================

export function createAgentPool(
  provider: IProvider,
  toolRegistry?: IToolRegistry
): AgentPool {
  return new AgentPool(provider, toolRegistry)
}
