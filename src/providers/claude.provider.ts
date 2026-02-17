/**
 * Claude Provider (Anthropic)
 *
 * Implements IProvider for Anthropic's Claude models.
 * Supports streaming, function calling, extended thinking, and vision.
 */

import Anthropic from '@anthropic-ai/sdk'
import { randomUUID } from 'node:crypto'
import {
  IProvider,
  CompletionRequest,
  CompletionResponse,
  StreamChunk,
  HealthCheckResult,
  HealthStatus,
  ProviderCapability
} from '../core/interfaces/index.js'

// =============================================================================
// CONFIG
// =============================================================================

export interface ClaudeProviderConfig {
  apiKey: string
  model?: string
  baseURL?: string
  maxRetries?: number
  timeout?: number
  /** Default max tokens (Claude requires this) */
  defaultMaxTokens?: number
}

const DEFAULT_MODEL = 'claude-opus-4-5-20251101'
const DEFAULT_MAX_TOKENS = 8192

// Approximate token counting (4 chars ≈ 1 token)
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

// =============================================================================
// PROVIDER
// =============================================================================

export class ClaudeProvider implements IProvider {
  readonly name = 'claude'
  readonly priority = 1
  readonly model: string
  readonly capabilities: ProviderCapability[] = [
    ProviderCapability.COMPLETION,
    ProviderCapability.STREAMING,
    ProviderCapability.FUNCTION_CALLING,
    ProviderCapability.VISION,
    ProviderCapability.EXTENDED_THINKING
  ]

  private client: Anthropic
  private config: Required<ClaudeProviderConfig>

  constructor(config: ClaudeProviderConfig) {
    this.config = {
      apiKey: config.apiKey,
      model: config.model ?? DEFAULT_MODEL,
      baseURL: config.baseURL ?? 'https://api.anthropic.com',
      maxRetries: config.maxRetries ?? 2,
      timeout: config.timeout ?? 30_000,
      defaultMaxTokens: config.defaultMaxTokens ?? DEFAULT_MAX_TOKENS
    }
    this.model = this.config.model
    this.client = new Anthropic({
      apiKey: this.config.apiKey,
      baseURL: this.config.baseURL,
      maxRetries: this.config.maxRetries,
      timeout: this.config.timeout
    })
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const start = Date.now()

    const params = this.buildParams(request)
    const response = await this.client.messages.create({
      ...params,
      stream: false
    })

    const content = response.content
      .filter(block => block.type === 'text')
      .map(block => (block as Anthropic.TextBlock).text)
      .join('')

    const toolCalls = response.content
      .filter(block => block.type === 'tool_use')
      .map(block => {
        const tb = block as Anthropic.ToolUseBlock
        return {
          id: tb.id,
          name: tb.name,
          arguments: tb.input as Record<string, unknown>
        }
      })

    return {
      id: response.id,
      model: response.model,
      content,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: this.mapStopReason(response.stop_reason),
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        totalTokens: response.usage.input_tokens + response.usage.output_tokens,
        cacheReadTokens: (response.usage as unknown as Record<string, number>).cache_read_input_tokens,
        cacheWriteTokens: (response.usage as unknown as Record<string, number>).cache_creation_input_tokens
      },
      latencyMs: Date.now() - start
    }
  }

  async *stream(request: CompletionRequest): AsyncIterable<StreamChunk> {
    const params = this.buildParams(request)
    const stream = this.client.messages.stream(params)

    let responseId: string = randomUUID()
    let currentToolId: string | undefined
    let currentToolName: string | undefined

    for await (const event of stream) {
      if (event.type === 'message_start') {
        responseId = event.message.id
        continue
      }

      if (event.type === 'content_block_start') {
        if (event.content_block.type === 'tool_use') {
          currentToolId = event.content_block.id
          currentToolName = event.content_block.name
          yield {
            id: responseId,
            type: 'tool_call_start',
            toolCall: {
              id: currentToolId,
              name: currentToolName
            }
          }
        }
        continue
      }

      if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          yield {
            id: responseId,
            type: 'content',
            content: event.delta.text
          }
        } else if (event.delta.type === 'input_json_delta') {
          yield {
            id: responseId,
            type: 'tool_call_delta',
            toolCall: {
              argumentsDelta: event.delta.partial_json
            }
          }
        }
        continue
      }

      if (event.type === 'content_block_stop') {
        if (currentToolId) {
          yield {
            id: responseId,
            type: 'tool_call_end',
            toolCall: { id: currentToolId }
          }
          currentToolId = undefined
          currentToolName = undefined
        }
        continue
      }

      if (event.type === 'message_delta') {
        if (event.usage) {
          yield {
            id: responseId,
            type: 'done',
            usage: {
              inputTokens: 0, // not available in delta
              outputTokens: event.usage.output_tokens,
              totalTokens: event.usage.output_tokens
            }
          }
        }
        continue
      }
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now()
    try {
      await this.client.messages.create({
        model: this.model,
        max_tokens: 10,
        messages: [{ role: 'user', content: 'ping' }]
      })
      return {
        status: HealthStatus.HEALTHY,
        latencyMs: Date.now() - start,
        lastChecked: new Date()
      }
    } catch (error) {
      return {
        status: HealthStatus.UNHEALTHY,
        latencyMs: Date.now() - start,
        lastChecked: new Date(),
        message: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  async countTokens(text: string): Promise<number> {
    return estimateTokens(text)
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  private buildParams(request: CompletionRequest): Anthropic.MessageCreateParamsNonStreaming {
    const messages: Anthropic.MessageParam[] = request.messages
      .filter(m => m.role !== 'system')
      .map(m => ({
        role: m.role as 'user' | 'assistant',
        content: m.content
      }))

    const systemPrompt = request.systemPrompt ??
      request.messages.find(m => m.role === 'system')?.content

    const tools: Anthropic.Tool[] | undefined = request.tools?.map(t => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema as Anthropic.Tool.InputSchema
    }))

    const toolChoice = this.mapToolChoice(request.toolChoice)

    return {
      model: request.model ?? this.model,
      max_tokens: request.maxTokens ?? this.config.defaultMaxTokens,
      messages,
      system: systemPrompt,
      temperature: request.temperature,
      top_p: request.topP,
      stop_sequences: request.stopSequences,
      tools: tools && tools.length > 0 ? tools : undefined,
      tool_choice: toolChoice
    }
  }

  private mapStopReason(reason: string | null): CompletionResponse['finishReason'] {
    switch (reason) {
      case 'end_turn': return 'stop'
      case 'max_tokens': return 'length'
      case 'tool_use': return 'tool_calls'
      case 'stop_sequence': return 'stop'
      default: return 'stop'
    }
  }

  private mapToolChoice(
    choice: CompletionRequest['toolChoice']
  ): Anthropic.ToolChoiceAuto | Anthropic.ToolChoiceTool | Anthropic.ToolChoiceAny | undefined {
    if (!choice) return undefined
    if (choice === 'auto') return { type: 'auto' }
    if (choice === 'none') return undefined
    if (choice === 'required') return { type: 'any' }
    if (typeof choice === 'object' && 'name' in choice) {
      return { type: 'tool', name: choice.name }
    }
    return undefined
  }
}
