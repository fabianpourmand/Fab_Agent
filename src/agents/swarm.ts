/**
 * Agent Swarm System
 *
 * Implements multi-agent coordination patterns:
 *   - Supervisor-subordinate hierarchies
 *   - Chain execution (sequential handoff)
 *   - Fan-out patterns (parallel distribution)
 *   - Team visualization and monitoring
 *
 * Inspired by Agent Zero, TinyClaw, and NanoClaw patterns.
 *
 * @module agents/swarm
 */

import { randomUUID } from 'crypto'
import { EventEmitter } from 'events'
import { z } from 'zod'
import { createOrchestrator } from './orchestrator.js'
import type { PooledAgent } from './agent-pool.js'
import { IProvider, IToolRegistry } from '../core/interfaces/index.js'
import { AgentError } from '../core/errors/index.js'
import { getRootLogger } from '../observability/logger.js'

// =============================================================================
// TYPES & SCHEMAS
// =============================================================================

/**
 * Agent role in the swarm hierarchy
 */
export enum SwarmRole {
  SUPERVISOR = 'supervisor',
  WORKER = 'worker',
  SPECIALIST = 'specialist'
}

/**
 * Swarm execution pattern
 */
export enum ExecutionPattern {
  /** Sequential handoff between agents */
  CHAIN = 'chain',
  /** Parallel distribution to multiple agents */
  FAN_OUT = 'fan_out',
  /** Single agent with supervisor oversight */
  SUPERVISED = 'supervised',
  /** Consensus from multiple agents */
  CONSENSUS = 'consensus'
}

/**
 * Swarm agent configuration
 */
export const SwarmAgentConfigSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  role: z.nativeEnum(SwarmRole),
  systemPrompt: z.string(),
  /** Specialist domain (e.g., "code", "research", "writing") */
  specialty: z.string().optional(),
  /** Parent supervisor ID (null for top-level) */
  supervisorId: z.string().nullable().optional(),
  /** Max tasks before auto-terminate (0 = unlimited) */
  maxTasks: z.number().int().nonnegative().default(0)
})

export type SwarmAgentConfig = z.infer<typeof SwarmAgentConfigSchema>

/**
 * Swarm agent with hierarchy info
 */
export interface SwarmAgent extends PooledAgent {
  role: SwarmRole
  specialty?: string
  supervisorId: string | null
  subordinateIds: string[]
  tasksCompleted: number
  maxTasks: number
}

/**
 * Task in the swarm
 */
export interface SwarmTask {
  id: string
  content: string
  pattern: ExecutionPattern
  status: 'pending' | 'running' | 'completed' | 'failed'
  assignedAgents: string[]
  results: Map<string, SwarmTaskResult>
  finalResult?: string
  createdAt: Date
  completedAt?: Date
  metadata?: Record<string, unknown>
}

/**
 * Individual agent's result for a task
 */
export interface SwarmTaskResult {
  agentId: string
  agentName: string
  content: string
  tokensUsed: number
  durationMs: number
  error?: string
}

/**
 * Swarm event types for visualization
 */
export interface SwarmEvents {
  'agent:spawned': { agent: SwarmAgent }
  'agent:terminated': { agentId: string; reason: string }
  'task:created': { task: SwarmTask }
  'task:assigned': { taskId: string; agentId: string }
  'task:progress': { taskId: string; agentId: string; status: string }
  'task:completed': { task: SwarmTask }
  'message:sent': { from: string; to: string; content: string }
  'hierarchy:changed': { agents: SwarmAgent[] }
}

/**
 * Swarm statistics
 */
export interface SwarmStats {
  totalAgents: number
  supervisors: number
  workers: number
  specialists: number
  activeTasks: number
  completedTasks: number
  totalTokensUsed: number
}

// =============================================================================
// SWARM MANAGER
// =============================================================================

export class SwarmManager extends EventEmitter {
  private readonly agents = new Map<string, SwarmAgent>()
  private readonly tasks = new Map<string, SwarmTask>()
  private readonly logger = getRootLogger().child({ component: 'SwarmManager' })
  private totalTokensUsed = 0
  private completedTaskCount = 0

  constructor(
    private readonly provider: IProvider,
    private readonly toolRegistry?: IToolRegistry
  ) {
    super()
  }

  // ===========================================================================
  // Agent Management
  // ===========================================================================

  /**
   * Spawn a new agent in the swarm
   */
  spawn(config: SwarmAgentConfig): SwarmAgent {
    const parsed = SwarmAgentConfigSchema.parse(config)
    const id = parsed.id ?? randomUUID()

    // Create the underlying orchestrator
    const orchestrator = createOrchestrator(this.provider, this.toolRegistry, {
      id,
      name: parsed.name,
      systemPrompt: this.buildSwarmSystemPrompt(parsed)
    })

    const agent: SwarmAgent = {
      id,
      name: parsed.name,
      orchestrator,
      createdAt: new Date(),
      lastActiveAt: new Date(),
      ephemeral: false,
      taskCount: 0,
      role: parsed.role,
      specialty: parsed.specialty,
      supervisorId: parsed.supervisorId ?? null,
      subordinateIds: [],
      tasksCompleted: 0,
      maxTasks: parsed.maxTasks
    }

    // Register with supervisor if specified
    if (parsed.supervisorId) {
      const supervisor = this.agents.get(parsed.supervisorId)
      if (supervisor) {
        supervisor.subordinateIds.push(id)
      }
    }

    this.agents.set(id, agent)
    this.logger.info({ agentId: id, name: parsed.name, role: parsed.role }, 'Swarm agent spawned')
    this.emit('agent:spawned', { agent })
    this.emit('hierarchy:changed', { agents: this.listAgents() })

    return agent
  }

  /**
   * Spawn a team of agents with a supervisor
   */
  spawnTeam(config: {
    teamName: string
    supervisorPrompt: string
    workers: Array<{ name: string; specialty: string; systemPrompt: string }>
  }): { supervisor: SwarmAgent; workers: SwarmAgent[] } {
    // Create supervisor
    const supervisor = this.spawn({
      name: `${config.teamName}-supervisor`,
      role: SwarmRole.SUPERVISOR,
      systemPrompt: config.supervisorPrompt,
      supervisorId: null,
      maxTasks: 0
    })

    // Create workers under supervisor
    const workers = config.workers.map((w) =>
      this.spawn({
        name: w.name,
        role: SwarmRole.SPECIALIST,
        specialty: w.specialty,
        systemPrompt: w.systemPrompt,
        supervisorId: supervisor.id,
        maxTasks: 0
      })
    )

    this.logger.info({
      teamName: config.teamName,
      supervisorId: supervisor.id,
      workerCount: workers.length
    }, 'Team spawned')

    return { supervisor, workers }
  }

  /**
   * Get an agent by ID
   */
  getAgent(agentId: string): SwarmAgent | undefined {
    return this.agents.get(agentId)
  }

  /**
   * List all agents in the swarm
   */
  listAgents(): SwarmAgent[] {
    return Array.from(this.agents.values())
  }

  /**
   * Get the hierarchy tree starting from a root agent
   */
  getHierarchy(rootId?: string): SwarmAgent[] {
    if (!rootId) {
      // Return all top-level agents (no supervisor)
      return this.listAgents().filter((a) => a.supervisorId === null)
    }

    const root = this.agents.get(rootId)
    if (!root) return []

    const result: SwarmAgent[] = [root]
    for (const subId of root.subordinateIds) {
      result.push(...this.getHierarchy(subId))
    }
    return result
  }

  /**
   * Terminate an agent
   */
  async terminate(agentId: string, reason = 'manual'): Promise<boolean> {
    const agent = this.agents.get(agentId)
    if (!agent) return false

    // Remove from supervisor's subordinates
    if (agent.supervisorId) {
      const supervisor = this.agents.get(agent.supervisorId)
      if (supervisor) {
        supervisor.subordinateIds = supervisor.subordinateIds.filter((id) => id !== agentId)
      }
    }

    // Terminate subordinates first
    for (const subId of agent.subordinateIds) {
      await this.terminate(subId, 'supervisor_terminated')
    }

    // Shutdown orchestrator
    if (agent.orchestrator.isInitialized()) {
      await agent.orchestrator.shutdown()
    }

    this.agents.delete(agentId)
    this.logger.info({ agentId, reason }, 'Swarm agent terminated')
    this.emit('agent:terminated', { agentId, reason })
    this.emit('hierarchy:changed', { agents: this.listAgents() })

    return true
  }

  // ===========================================================================
  // Task Execution Patterns
  // ===========================================================================

  /**
   * Execute a task using chain pattern (sequential handoff)
   */
  async executeChain(
    content: string,
    agentIds: string[],
    metadata?: Record<string, unknown>
  ): Promise<SwarmTask> {
    const task = this.createTask(content, ExecutionPattern.CHAIN, agentIds, metadata)

    try {
      let currentInput = content

      for (const agentId of agentIds) {
        const agent = this.agents.get(agentId)
        if (!agent) throw AgentError.notFound(agentId)

        this.emit('task:assigned', { taskId: task.id, agentId })
        this.emit('task:progress', { taskId: task.id, agentId, status: 'processing' })

        const start = Date.now()
        if (!agent.orchestrator.isInitialized()) {
          await agent.orchestrator.initialize()
        }

        const response = await agent.orchestrator.process({
          content: currentInput,
          conversationId: task.id
        })

        const result: SwarmTaskResult = {
          agentId,
          agentName: agent.name,
          content: response.content,
          tokensUsed: response.metadata?.tokensUsed as number ?? 0,
          durationMs: Date.now() - start
        }

        task.results.set(agentId, result)
        this.totalTokensUsed += result.tokensUsed
        agent.tasksCompleted++
        agent.lastActiveAt = new Date()

        // Pass output to next agent
        currentInput = `Previous agent (${agent.name}) output:\n${response.content}\n\nContinue the task.`

        this.emit('message:sent', { from: agentId, to: agentIds[agentIds.indexOf(agentId) + 1] ?? 'user', content: response.content })
      }

      // Final result is the last agent's output
      const lastResult = task.results.get(agentIds[agentIds.length - 1])
      task.finalResult = lastResult?.content
      task.status = 'completed'
      task.completedAt = new Date()
      this.completedTaskCount++

      this.emit('task:completed', { task })
      return task
    } catch (err) {
      task.status = 'failed'
      task.completedAt = new Date()
      this.logger.error({ taskId: task.id, error: err }, 'Chain execution failed')
      throw err
    }
  }

  /**
   * Execute a task using fan-out pattern (parallel distribution)
   */
  async executeFanOut(
    content: string,
    agentIds: string[],
    metadata?: Record<string, unknown>
  ): Promise<SwarmTask> {
    const task = this.createTask(content, ExecutionPattern.FAN_OUT, agentIds, metadata)

    try {
      // Execute in parallel
      const promises = agentIds.map(async (agentId) => {
        const agent = this.agents.get(agentId)
        if (!agent) throw AgentError.notFound(agentId)

        this.emit('task:assigned', { taskId: task.id, agentId })
        this.emit('task:progress', { taskId: task.id, agentId, status: 'processing' })

        const start = Date.now()
        if (!agent.orchestrator.isInitialized()) {
          await agent.orchestrator.initialize()
        }

        const response = await agent.orchestrator.process({
          content,
          conversationId: `${task.id}-${agentId}`
        })

        const result: SwarmTaskResult = {
          agentId,
          agentName: agent.name,
          content: response.content,
          tokensUsed: response.metadata?.tokensUsed as number ?? 0,
          durationMs: Date.now() - start
        }

        task.results.set(agentId, result)
        this.totalTokensUsed += result.tokensUsed
        agent.tasksCompleted++
        agent.lastActiveAt = new Date()

        return result
      })

      await Promise.all(promises)

      // Combine results
      const allResults = Array.from(task.results.values())
      task.finalResult = allResults.map((r) => `[${r.agentName}]: ${r.content}`).join('\n\n---\n\n')
      task.status = 'completed'
      task.completedAt = new Date()
      this.completedTaskCount++

      this.emit('task:completed', { task })
      return task
    } catch (err) {
      task.status = 'failed'
      task.completedAt = new Date()
      this.logger.error({ taskId: task.id, error: err }, 'Fan-out execution failed')
      throw err
    }
  }

  /**
   * Execute with supervisor oversight
   */
  async executeSupervised(
    content: string,
    supervisorId: string,
    workerId: string,
    metadata?: Record<string, unknown>
  ): Promise<SwarmTask> {
    const task = this.createTask(content, ExecutionPattern.SUPERVISED, [supervisorId, workerId], metadata)
    const supervisor = this.agents.get(supervisorId)
    const worker = this.agents.get(workerId)

    if (!supervisor) throw AgentError.notFound(supervisorId)
    if (!worker) throw AgentError.notFound(workerId)

    try {
      // Step 1: Supervisor analyzes and provides guidance
      this.emit('task:assigned', { taskId: task.id, agentId: supervisorId })

      if (!supervisor.orchestrator.isInitialized()) {
        await supervisor.orchestrator.initialize()
      }

      const supervisorStart = Date.now()
      const supervisorResponse = await supervisor.orchestrator.process({
        content: `You are supervising a worker agent. Analyze this task and provide clear instructions:\n\n${content}`,
        conversationId: `${task.id}-supervisor`
      })

      task.results.set(supervisorId, {
        agentId: supervisorId,
        agentName: supervisor.name,
        content: supervisorResponse.content,
        tokensUsed: supervisorResponse.metadata?.tokensUsed as number ?? 0,
        durationMs: Date.now() - supervisorStart
      })

      this.emit('message:sent', { from: supervisorId, to: workerId, content: supervisorResponse.content })

      // Step 2: Worker executes with supervisor's guidance
      this.emit('task:assigned', { taskId: task.id, agentId: workerId })

      if (!worker.orchestrator.isInitialized()) {
        await worker.orchestrator.initialize()
      }

      const workerStart = Date.now()
      const workerResponse = await worker.orchestrator.process({
        content: `Your supervisor has provided these instructions:\n\n${supervisorResponse.content}\n\nOriginal task:\n${content}\n\nExecute the task following the guidance.`,
        conversationId: `${task.id}-worker`
      })

      task.results.set(workerId, {
        agentId: workerId,
        agentName: worker.name,
        content: workerResponse.content,
        tokensUsed: workerResponse.metadata?.tokensUsed as number ?? 0,
        durationMs: Date.now() - workerStart
      })

      this.emit('message:sent', { from: workerId, to: supervisorId, content: workerResponse.content })

      // Step 3: Supervisor reviews and provides final output
      const reviewStart = Date.now()
      const reviewResponse = await supervisor.orchestrator.process({
        content: `Review your worker's output and provide the final response:\n\nWorker output:\n${workerResponse.content}`,
        conversationId: `${task.id}-supervisor`
      })

      const reviewResult: SwarmTaskResult = {
        agentId: supervisorId,
        agentName: `${supervisor.name} (review)`,
        content: reviewResponse.content,
        tokensUsed: reviewResponse.metadata?.tokensUsed as number ?? 0,
        durationMs: Date.now() - reviewStart
      }

      // Update totals
      const allTokens = Array.from(task.results.values()).reduce((sum, r) => sum + r.tokensUsed, 0) + reviewResult.tokensUsed
      this.totalTokensUsed += allTokens
      supervisor.tasksCompleted++
      worker.tasksCompleted++

      task.finalResult = reviewResponse.content
      task.status = 'completed'
      task.completedAt = new Date()
      this.completedTaskCount++

      this.emit('task:completed', { task })
      return task
    } catch (err) {
      task.status = 'failed'
      task.completedAt = new Date()
      this.logger.error({ taskId: task.id, error: err }, 'Supervised execution failed')
      throw err
    }
  }

  /**
   * Execute with consensus (multiple agents must agree)
   */
  async executeConsensus(
    content: string,
    agentIds: string[],
    _threshold = 0.5,
    metadata?: Record<string, unknown>
  ): Promise<SwarmTask> {
    // First, get all responses via fan-out
    const task = await this.executeFanOut(content, agentIds, metadata)

    // Then use a supervisor to synthesize consensus
    const supervisors = this.listAgents().filter((a) => a.role === SwarmRole.SUPERVISOR)
    if (supervisors.length === 0) {
      // No supervisor, just return combined results
      return task
    }

    const supervisor = supervisors[0]
    if (!supervisor.orchestrator.isInitialized()) {
      await supervisor.orchestrator.initialize()
    }

    const responses = Array.from(task.results.values())
      .map((r) => `[${r.agentName}]: ${r.content}`)
      .join('\n\n---\n\n')

    const consensusResponse = await supervisor.orchestrator.process({
      content: `Multiple agents have provided responses. Synthesize a consensus answer:\n\n${responses}`,
      conversationId: `${task.id}-consensus`
    })

    task.finalResult = consensusResponse.content
    return task
  }

  // ===========================================================================
  // Task Management
  // ===========================================================================

  /**
   * Create a new task
   */
  private createTask(
    content: string,
    pattern: ExecutionPattern,
    agentIds: string[],
    metadata?: Record<string, unknown>
  ): SwarmTask {
    const task: SwarmTask = {
      id: randomUUID(),
      content,
      pattern,
      status: 'running',
      assignedAgents: agentIds,
      results: new Map(),
      createdAt: new Date(),
      metadata
    }

    this.tasks.set(task.id, task)
    this.emit('task:created', { task })
    return task
  }

  /**
   * Get a task by ID
   */
  getTask(taskId: string): SwarmTask | undefined {
    return this.tasks.get(taskId)
  }

  /**
   * List all tasks
   */
  listTasks(filter?: { status?: SwarmTask['status'] }): SwarmTask[] {
    let tasks = Array.from(this.tasks.values())
    if (filter?.status) {
      tasks = tasks.filter((t) => t.status === filter.status)
    }
    return tasks
  }

  // ===========================================================================
  // Statistics & Visualization Data
  // ===========================================================================

  /**
   * Get swarm statistics
   */
  getStats(): SwarmStats {
    const agents = this.listAgents()
    return {
      totalAgents: agents.length,
      supervisors: agents.filter((a) => a.role === SwarmRole.SUPERVISOR).length,
      workers: agents.filter((a) => a.role === SwarmRole.WORKER).length,
      specialists: agents.filter((a) => a.role === SwarmRole.SPECIALIST).length,
      activeTasks: this.listTasks({ status: 'running' }).length,
      completedTasks: this.completedTaskCount,
      totalTokensUsed: this.totalTokensUsed
    }
  }

  /**
   * Get visualization data for the dashboard
   */
  getVisualizationData(): {
    agents: Array<{
      id: string
      name: string
      role: SwarmRole
      specialty?: string
      supervisorId: string | null
      subordinateIds: string[]
      status: 'idle' | 'processing' | 'error'
      tasksCompleted: number
      lastActiveAt: Date
    }>
    tasks: Array<{
      id: string
      content: string
      pattern: ExecutionPattern
      status: SwarmTask['status']
      assignedAgents: string[]
      createdAt: Date
      completedAt?: Date
    }>
    connections: Array<{
      from: string
      to: string
      type: 'hierarchy' | 'message'
    }>
  } {
    const agents = this.listAgents().map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      specialty: a.specialty,
      supervisorId: a.supervisorId,
      subordinateIds: a.subordinateIds,
      status: a.orchestrator.getStatus().state,
      tasksCompleted: a.tasksCompleted,
      lastActiveAt: a.lastActiveAt
    }))

    const tasks = this.listTasks().map((t) => ({
      id: t.id,
      content: t.content.substring(0, 100),
      pattern: t.pattern,
      status: t.status,
      assignedAgents: t.assignedAgents,
      createdAt: t.createdAt,
      completedAt: t.completedAt
    }))

    // Build connections from hierarchy
    const connections: Array<{ from: string; to: string; type: 'hierarchy' | 'message' }> = []
    for (const agent of this.listAgents()) {
      if (agent.supervisorId) {
        connections.push({ from: agent.supervisorId, to: agent.id, type: 'hierarchy' })
      }
    }

    return { agents, tasks, connections }
  }

  // ===========================================================================
  // Internal Helpers
  // ===========================================================================

  /**
   * Build system prompt with swarm context
   */
  private buildSwarmSystemPrompt(config: SwarmAgentConfig): string {
    let prompt = config.systemPrompt

    if (config.role === SwarmRole.SUPERVISOR) {
      prompt += '\n\nYou are a SUPERVISOR agent. Your role is to:\n- Analyze tasks and break them into subtasks\n- Provide clear instructions to worker agents\n- Review and synthesize worker outputs\n- Ensure quality and consistency'
    } else if (config.role === SwarmRole.SPECIALIST) {
      prompt += `\n\nYou are a SPECIALIST agent${config.specialty ? ` focused on ${config.specialty}` : ''}. Your role is to:\n- Execute tasks within your specialty\n- Provide detailed, expert-level output\n- Follow supervisor guidance when provided`
    } else {
      prompt += '\n\nYou are a WORKER agent. Your role is to:\n- Execute assigned tasks efficiently\n- Follow instructions from supervisors\n- Report results clearly'
    }

    return prompt
  }
}

// =============================================================================
// FACTORY
// =============================================================================

export function createSwarmManager(
  provider: IProvider,
  toolRegistry?: IToolRegistry
): SwarmManager {
  return new SwarmManager(provider, toolRegistry)
}
