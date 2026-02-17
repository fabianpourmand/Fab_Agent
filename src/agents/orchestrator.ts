/**
 * Agent Orchestrator
 *
 * Implements the container's IAgent interface.
 * Provides a full agentic loop:
 *   1. Receive AgentMessage
 *   2. Build prompt with context and system prompt
 *   3. Call LLM provider (via interfaces/index.ts IProvider)
 *   4. Execute tool calls if returned
 *   5. Return AgentResponse
 *
 * The orchestrator supports multi-turn conversations via conversationId.
 */

import { randomUUID } from 'crypto'
import {
  IAgent,
  AgentMessage,
  AgentResponse,
  AgentStatus as ContainerAgentStatus
} from '../core/container.js'
import {
  IProvider,
  IToolRegistry,
  CompletionRequest,
  ToolResult,
  ToolExecutionStatus
} from '../core/interfaces/index.js'
import { getRootLogger } from '../observability/logger.js'

// =============================================================================
// CONFIG
// =============================================================================

export interface OrchestratorConfig {
  id?: string
  name?: string
  type?: string
  /** System prompt injected at the start of every conversation */
  systemPrompt?: string
  /** Max tool call iterations per message to prevent loops */
  maxIterations?: number
  /** Model override (uses provider default if not set) */
  model?: string
  /** Max tokens for completions */
  maxTokens?: number
}

// Conversation history entry
interface Turn {
  role: 'user' | 'assistant' | 'tool'
  content: string
  name?: string
  toolCallId?: string
}

// =============================================================================
// ORCHESTRATOR
// =============================================================================

export class AgentOrchestrator implements IAgent {
  readonly id: string
  readonly name: string
  readonly type: string

  private readonly config: Required<OrchestratorConfig>
  private readonly logger = getRootLogger().child({ component: 'AgentOrchestrator' })
  private readonly conversations = new Map<string, Turn[]>()
  private _initialized = false

  // Metrics
  private messagesProcessed = 0
  private tokensUsed = 0
  private toolsExecuted = 0
  private totalResponseTimeMs = 0

  // Status
  private state: 'idle' | 'processing' | 'error' = 'idle'
  private currentTask?: string
  private lastActivity?: Date

  constructor(
    private readonly provider: IProvider,
    private readonly toolRegistry?: IToolRegistry,
    config: OrchestratorConfig = {}
  ) {
    this.id = config.id ?? randomUUID()
    this.name = config.name ?? 'AgentOrchestrator'
    this.type = config.type ?? 'orchestrator'
    this.config = {
      id: this.id,
      name: this.name,
      type: this.type,
      systemPrompt: config.systemPrompt ?? 'You are a helpful AI assistant.',
      maxIterations: config.maxIterations ?? 10,
      model: config.model ?? '',
      maxTokens: config.maxTokens ?? 4096
    }
  }

  // ===========================================================================
  // ILifecycle
  // ===========================================================================

  async initialize(): Promise<void> {
    this._initialized = true
    this.logger.info({ id: this.id, name: this.name }, 'AgentOrchestrator initialized')
  }

  async shutdown(): Promise<void> {
    this.conversations.clear()
    this._initialized = false
    this.logger.info({ id: this.id }, 'AgentOrchestrator shut down')
  }

  isInitialized(): boolean {
    return this._initialized
  }

  // ===========================================================================
  // IAgent
  // ===========================================================================

  async process(message: AgentMessage): Promise<AgentResponse> {
    const start = Date.now()
    this.state = 'processing'
    this.currentTask = message.content.substring(0, 80)
    this.lastActivity = new Date()

    try {
      const result = await this.runAgentLoop(message)
      this.messagesProcessed++
      this.totalResponseTimeMs += Date.now() - start
      this.state = 'idle'
      return result
    } catch (err) {
      this.state = 'error'
      this.logger.error({
        agentId: this.id,
        error: err instanceof Error ? err.message : String(err)
      }, 'Agent process error')
      throw err
    } finally {
      this.currentTask = undefined
    }
  }

  getStatus(): ContainerAgentStatus {
    return {
      state: this.state,
      currentTask: this.currentTask,
      lastActivity: this.lastActivity
    }
  }

  // ===========================================================================
  // Extended Metrics (public utility)
  // ===========================================================================

  getMetrics() {
    const count = this.messagesProcessed
    return {
      messagesProcessed: count,
      tokensUsed: this.tokensUsed,
      toolsExecuted: this.toolsExecuted,
      avgResponseTimeMs: count > 0 ? Math.round(this.totalResponseTimeMs / count) : 0
    }
  }

  clearConversation(conversationId: string): void {
    this.conversations.delete(conversationId)
  }

  // ===========================================================================
  // Agentic Loop
  // ===========================================================================

  private async runAgentLoop(message: AgentMessage): Promise<AgentResponse> {
    const conversationId = message.conversationId ?? randomUUID()
    const history = this.conversations.get(conversationId) ?? []

    // Add user turn
    history.push({ role: 'user', content: message.content })
    this.conversations.set(conversationId, history)

    const actions: AgentResponse['actions'] = []
    let finalContent = ''
    let totalTokens = 0

    for (let iter = 0; iter < this.config.maxIterations; iter++) {
      const tools = this.toolRegistry
        ? this.toolRegistry.getToolDefinitions()
        : []

      const request: CompletionRequest = {
        systemPrompt: this.config.systemPrompt,
        messages: this.buildMessages(history),
        model: this.config.model || undefined,
        maxTokens: this.config.maxTokens,
        tools: tools.length > 0 ? tools : undefined
      }

      const response = await this.provider.complete(request)
      totalTokens += response.usage.totalTokens
      this.tokensUsed += response.usage.totalTokens

      // Store assistant turn
      history.push({ role: 'assistant', content: response.content })

      // No tool calls — we're done
      if (!response.toolCalls || response.toolCalls.length === 0) {
        finalContent = response.content
        break
      }

      // Execute tool calls
      for (const tc of response.toolCalls) {
        const toolResult = await this.executeTool(tc.name, tc.arguments)
        this.toolsExecuted++

        const resultStr = typeof toolResult.output === 'string'
          ? toolResult.output
          : JSON.stringify(toolResult.output ?? toolResult.error ?? '')

        history.push({
          role: 'tool',
          content: resultStr,
          name: tc.name,
          toolCallId: tc.id
        })

        actions.push({
          type: 'tool_call',
          tool: tc.name,
          input: tc.arguments,
          output: toolResult.output
        })
      }

      // If finish reason is not tool_calls, we're done after executing
      if (response.finishReason !== 'tool_calls') {
        finalContent = response.content
        break
      }
    }

    if (!finalContent) {
      // Max iterations reached — return the last assistant content
      const lastAssistant = [...history].reverse().find((t) => t.role === 'assistant')
      finalContent = lastAssistant?.content ?? 'I was unable to complete the task.'
    }

    return {
      content: finalContent,
      actions: actions.length > 0 ? actions : undefined,
      metadata: { tokensUsed: totalTokens, conversationId }
    }
  }

  private async executeTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<ToolResult> {
    if (!this.toolRegistry) {
      return {
        status: ToolExecutionStatus.FAILURE,
        error: 'No tool registry available',
        durationMs: 0
      }
    }

    const tool = this.toolRegistry.get(name)
    if (!tool) {
      return {
        status: ToolExecutionStatus.FAILURE,
        error: `Tool '${name}' not found`,
        durationMs: 0
      }
    }

    const start = Date.now()
    try {
      const result = await tool.execute(args, {
        agentId: this.id,
        timeout: 30_000
      })
      return { ...result, durationMs: Date.now() - start }
    } catch (err) {
      return {
        status: ToolExecutionStatus.FAILURE,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - start
      }
    }
  }

  private buildMessages(history: Turn[]): CompletionRequest['messages'] {
    return history.map((turn) => ({
      role: turn.role,
      content: turn.content,
      name: turn.name,
      toolCallId: turn.toolCallId
    }))
  }
}

// =============================================================================
// FACTORY
// =============================================================================

export function createOrchestrator(
  provider: IProvider,
  toolRegistry?: IToolRegistry,
  config?: OrchestratorConfig
): AgentOrchestrator {
  return new AgentOrchestrator(provider, toolRegistry, config)
}


