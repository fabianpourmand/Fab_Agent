/**
 * LLM-Powered Heartbeat Service
 *
 * Extends the basic HeartbeatService with LLM-driven proactive tasks.
 * The agent can periodically:
 *   - Check on user goals and progress
 *   - Summarize recent activity
 *   - Provide proactive suggestions
 *   - Monitor for issues and alert
 *   - Perform background research
 *
 * @module scheduler/llm-heartbeat.service
 */

import { randomUUID } from 'crypto'
import { z } from 'zod'
import { HeartbeatService, HeartbeatConfig } from './heartbeat.service.js'
import { IProvider, CompletionRequest } from '../core/interfaces/index.js'
import { IMemory } from '../core/container.js'
import { getRootLogger } from '../observability/logger.js'

// =============================================================================
// TYPES & SCHEMAS
// =============================================================================

/**
 * LLM Heartbeat task type
 */
export enum LLMHeartbeatType {
  /** Summarize recent conversations/activity */
  SUMMARY = 'summary',
  /** Check on user's stated goals */
  GOAL_CHECK = 'goal_check',
  /** Proactive suggestions based on context */
  SUGGESTIONS = 'suggestions',
  /** Monitor for issues/anomalies */
  MONITORING = 'monitoring',
  /** Background research on a topic */
  RESEARCH = 'research',
  /** General proactive check-in */
  CHECK_IN = 'check_in',
  /** Custom prompt execution */
  CUSTOM = 'custom'
}

/**
 * LLM Heartbeat configuration
 */
export const LLMHeartbeatConfigSchema = z.object({
  /** Unique name for this heartbeat */
  name: z.string().min(1),
  /** Type of proactive task */
  type: z.nativeEnum(LLMHeartbeatType),
  /** Interval in milliseconds */
  intervalMs: z.number().int().positive(),
  /** Whether to run immediately on registration */
  runImmediately: z.boolean().default(false),
  /** Custom prompt (required for CUSTOM type) */
  customPrompt: z.string().optional(),
  /** Context namespace to pull memories from */
  contextNamespace: z.string().optional(),
  /** Max tokens for LLM response */
  maxTokens: z.number().int().positive().default(1024),
  /** Whether to store results in memory */
  storeResults: z.boolean().default(true),
  /** Callback for results (e.g., send to channel) - validated at runtime */
  onResult: z.any().optional()
})

export type LLMHeartbeatConfig = z.infer<typeof LLMHeartbeatConfigSchema>

/**
 * Heartbeat result
 */
export interface LLMHeartbeatResult {
  id: string
  heartbeatName: string
  type: LLMHeartbeatType
  content: string
  tokensUsed: number
  executedAt: Date
  durationMs: number
}

// =============================================================================
// PROMPTS BY TYPE
// =============================================================================

const HEARTBEAT_PROMPTS: Record<LLMHeartbeatType, string> = {
  [LLMHeartbeatType.SUMMARY]: `You are performing a periodic summary task. Based on any recent context provided, create a brief summary of:
- Key activities and conversations
- Important decisions made
- Outstanding items or questions
- Progress on any ongoing tasks

Keep the summary concise and actionable.`,

  [LLMHeartbeatType.GOAL_CHECK]: `You are performing a goal check task. Review the user's stated goals and recent activity to assess:
- Progress towards goals
- Any blockers or challenges
- Suggested next steps
- Priorities for the upcoming period

Provide constructive feedback and actionable recommendations.`,

  [LLMHeartbeatType.SUGGESTIONS]: `You are performing a proactive suggestions task. Based on recent context, provide:
- Helpful suggestions the user might not have considered
- Optimizations or improvements
- Resources or tools that could help
- Potential issues to watch out for

Be helpful but not overwhelming.`,

  [LLMHeartbeatType.MONITORING]: `You are performing a monitoring task. Check for:
- Any anomalies or issues in recent activity
- Potential problems that need attention
- Security or performance concerns
- Items that may have been forgotten

Report findings clearly with severity levels.`,

  [LLMHeartbeatType.RESEARCH]: `You are performing a background research task. The user has requested periodic updates on a topic. Provide:
- Latest relevant information
- Key developments or changes
- Important insights
- Recommended actions based on findings

Be thorough but concise.`,

  [LLMHeartbeatType.CHECK_IN]: `You are performing a friendly check-in. Provide:
- A brief status update
- Any items needing attention
- Helpful reminders
- An encouraging note

Keep it brief and friendly.`,

  [LLMHeartbeatType.CUSTOM]: '' // Set via customPrompt
}

// =============================================================================
// LLM HEARTBEAT SERVICE
// =============================================================================

export class LLMHeartbeatService {
  private readonly baseService = new HeartbeatService()
  private readonly configs = new Map<string, LLMHeartbeatConfig>()
  private readonly results: LLMHeartbeatResult[] = []
  private readonly logger = getRootLogger().child({ component: 'LLMHeartbeatService' })

  constructor(
    private readonly provider: IProvider,
    private readonly memory?: IMemory
  ) {}

  // ===========================================================================
  // Registration
  // ===========================================================================

  /**
   * Register an LLM-powered heartbeat
   */
  register(config: LLMHeartbeatConfig): void {
    const parsed = LLMHeartbeatConfigSchema.parse(config)

    if (parsed.type === LLMHeartbeatType.CUSTOM && !parsed.customPrompt) {
      throw new Error('customPrompt is required for CUSTOM heartbeat type')
    }

    this.configs.set(parsed.name, parsed)

    const heartbeatConfig: HeartbeatConfig = {
      intervalMs: parsed.intervalMs,
      runImmediately: parsed.runImmediately,
      handler: async (name, tick) => {
        await this.executeHeartbeat(name, tick)
      }
    }

    this.baseService.register(parsed.name, heartbeatConfig)
    this.logger.info({
      name: parsed.name,
      type: parsed.type,
      intervalMs: parsed.intervalMs
    }, 'LLM heartbeat registered')
  }

  /**
   * Unregister an LLM heartbeat
   */
  unregister(name: string): boolean {
    this.configs.delete(name)
    return this.baseService.unregister(name)
  }

  /**
   * Manually trigger an LLM heartbeat
   */
  async trigger(name: string): Promise<LLMHeartbeatResult> {
    const config = this.configs.get(name)
    if (!config) throw new Error(`LLM heartbeat '${name}' not found`)

    const status = this.baseService.getStatus(name)
    return this.executeHeartbeat(name, status?.tick ?? 0)
  }

  // ===========================================================================
  // Execution
  // ===========================================================================

  /**
   * Execute a heartbeat task
   */
  private async executeHeartbeat(name: string, tick: number): Promise<LLMHeartbeatResult> {
    const config = this.configs.get(name)
    if (!config) throw new Error(`LLM heartbeat config '${name}' not found`)

    const start = Date.now()
    this.logger.info({ name, tick, type: config.type }, 'Executing LLM heartbeat')

    try {
      // Build the prompt
      const systemPrompt = this.buildSystemPrompt(config)
      const contextPrompt = await this.buildContextPrompt(config)

      const request: CompletionRequest = {
        systemPrompt,
        messages: [{ role: 'user', content: contextPrompt }],
        maxTokens: config.maxTokens
      }

      const response = await this.provider.complete(request)

      const result: LLMHeartbeatResult = {
        id: randomUUID(),
        heartbeatName: name,
        type: config.type,
        content: response.content,
        tokensUsed: response.usage.totalTokens,
        executedAt: new Date(),
        durationMs: Date.now() - start
      }

      // Store result
      this.results.push(result)

      // Keep only last 100 results
      if (this.results.length > 100) {
        this.results.shift()
      }

      // Store in memory if configured
      if (config.storeResults && this.memory) {
        await this.memory.set(`heartbeat:result:${result.id}`, result, {
          namespace: 'heartbeat',
          tags: [config.type, name]
        })
      }

      // Call result callback if provided
      if (config.onResult) {
        try {
          await config.onResult(name, response.content)
        } catch (err) {
          this.logger.error({
            name,
            error: err instanceof Error ? err.message : String(err)
          }, 'Heartbeat onResult callback failed')
        }
      }

      this.logger.info({
        name,
        type: config.type,
        tokensUsed: result.tokensUsed,
        durationMs: result.durationMs
      }, 'LLM heartbeat completed')

      return result
    } catch (err) {
      this.logger.error({
        name,
        type: config.type,
        error: err instanceof Error ? err.message : String(err)
      }, 'LLM heartbeat execution failed')
      throw err
    }
  }

  /**
   * Build system prompt for heartbeat type
   */
  private buildSystemPrompt(config: LLMHeartbeatConfig): string {
    if (config.type === LLMHeartbeatType.CUSTOM && config.customPrompt) {
      return config.customPrompt
    }
    return HEARTBEAT_PROMPTS[config.type]
  }

  /**
   * Build context prompt with recent memories
   */
  private async buildContextPrompt(config: LLMHeartbeatConfig): Promise<string> {
    const parts: string[] = []

    parts.push(`Current time: ${new Date().toISOString()}`)
    parts.push(`Heartbeat: ${config.name} (${config.type})`)
    parts.push('')

    // Fetch recent context from memory if available
    if (this.memory && config.contextNamespace) {
      try {
        const recentMemories = await this.memory.search({
          text: '*',
          namespace: config.contextNamespace,
          limit: 10
        })

        if (recentMemories.length > 0) {
          parts.push('Recent context:')
          for (const mem of recentMemories) {
            // Handle different memory result formats
            const memAny = mem as unknown as Record<string, unknown>
            const content = memAny.content ?? memAny.value ?? JSON.stringify(mem)
            const contentStr = typeof content === 'string' ? content : JSON.stringify(content)
            parts.push(`- ${contentStr.substring(0, 200)}`)
          }
          parts.push('')
        }
      } catch (err) {
        this.logger.warn({ error: err }, 'Failed to fetch context for heartbeat')
      }
    }

    parts.push('Please perform your task and provide your response.')

    return parts.join('\n')
  }

  // ===========================================================================
  // Status & Results
  // ===========================================================================

  /**
   * Get status of an LLM heartbeat
   */
  getStatus(name: string): {
    active: boolean
    tick: number
    type: LLMHeartbeatType
    intervalMs: number
    lastResult?: LLMHeartbeatResult
  } | null {
    const config = this.configs.get(name)
    const status = this.baseService.getStatus(name)
    if (!config || !status) return null

    const lastResult = this.results.filter((r) => r.heartbeatName === name).pop()

    return {
      active: status.active,
      tick: status.tick,
      type: config.type,
      intervalMs: status.intervalMs,
      lastResult
    }
  }

  /**
   * List all registered LLM heartbeat names
   */
  listNames(): string[] {
    return Array.from(this.configs.keys())
  }

  /**
   * Get recent results
   */
  getResults(filter?: { name?: string; type?: LLMHeartbeatType; limit?: number }): LLMHeartbeatResult[] {
    let results = [...this.results]

    if (filter?.name) {
      results = results.filter((r) => r.heartbeatName === filter.name)
    }
    if (filter?.type) {
      results = results.filter((r) => r.type === filter.type)
    }

    results.reverse() // Most recent first

    if (filter?.limit) {
      results = results.slice(0, filter.limit)
    }

    return results
  }

  /**
   * Stop all LLM heartbeats
   */
  stopAll(): void {
    for (const name of this.listNames()) {
      this.unregister(name)
    }
    this.baseService.stopAll()
    this.logger.info('All LLM heartbeats stopped')
  }
}

// =============================================================================
// FACTORY
// =============================================================================

let _instance: LLMHeartbeatService | null = null

export function getLLMHeartbeatService(
  provider: IProvider,
  memory?: IMemory
): LLMHeartbeatService {
  if (!_instance) {
    _instance = new LLMHeartbeatService(provider, memory)
  }
  return _instance
}

export function createLLMHeartbeatService(
  provider: IProvider,
  memory?: IMemory
): LLMHeartbeatService {
  return new LLMHeartbeatService(provider, memory)
}
