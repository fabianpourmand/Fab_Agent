/**
 * OpenAI Provider
 *
 * Implements IProvider for OpenAI models (GPT-4, GPT-3.5, o1, etc.).
 * Also supports OpenAI-compatible APIs: LM Studio, vLLM, LocalAI, Groq.
 */

import OpenAI from 'openai'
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

export interface OpenAIProviderConfig {
  apiKey: string
  model?: string
  /** Override base URL for OpenAI-compatible providers (LM Studio, vLLM, Groq) */
  baseURL?: string
  organization?: string
  maxRetries?: number
  timeout?: number
  /** Custom provider name for OpenAI-compatible services */
  providerName?: string
}

const DEFAULT_MODEL = 'gpt-4o'

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

// =============================================================================
// PROVIDER
// =============================================================================

export class OpenAIProvider implements IProvider {
  readonly name: string
  readonly priority = 2
  readonly model: string
  readonly capabilities: ProviderCapability[] = [
    ProviderCapability.COMPLETION,
    ProviderCapability.STREAMING,
    ProviderCapability.FUNCTION_CALLING,
    ProviderCapability.VISION,
    ProviderCapability.EMBEDDINGS
  ]

  private client: OpenAI
  private config: Required<OpenAIProviderConfig>

  constructor(config: OpenAIProviderConfig) {
    this.config = {
      apiKey: config.apiKey,
      model: config.model ?? DEFAULT_MODEL,
      baseURL: config.baseURL ?? 'https://api.openai.com/v1',
      organization: config.organization ?? '',
      maxRetries: config.maxRetries ?? 2,
      timeout: config.timeout ?? 30_000,
      providerName: config.providerName ?? 'openai'
    }
    this.name = this.config.providerName
    this.model = this.config.model

    this.client = new OpenAI({
      apiKey: this.config.apiKey,
      baseURL: this.config.baseURL,
      organization: this.config.organization || undefined,
      maxRetries: this.config.maxRetries,
      timeout: this.config.timeout
    })
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const start = Date.now()

    const messages = this.buildMessages(request)
    const tools = this.buildTools(request)

    const response = await this.client.chat.completions.create({
      model: request.model ?? this.model,
      messages,
      max_tokens: request.maxTokens,
      temperature: request.temperature,
      top_p: request.topP,
      stop: request.stopSequences,
      tools: tools && tools.length > 0 ? tools : undefined,
      tool_choice: request.toolChoice
        ? this.mapToolChoice(request.toolChoice)
        : undefined,
      stream: false
    })

    const choice = response.choices[0]
    const content = choice.message.content ?? ''
    const toolCalls = choice.message.tool_calls
      ?.filter(tc => tc.type === 'function')
      .map(tc => {
        const fn = (tc as unknown as { id: string; function: { name: string; arguments: string } })
        return {
          id: fn.id,
          name: fn.function.name,
          arguments: JSON.parse(fn.function.arguments || '{}') as Record<string, unknown>
        }
      })

    return {
      id: response.id,
      model: response.model,
      content,
      toolCalls: toolCalls && toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: this.mapFinishReason(choice.finish_reason),
      usage: {
        inputTokens: response.usage?.prompt_tokens ?? 0,
        outputTokens: response.usage?.completion_tokens ?? 0,
        totalTokens: response.usage?.total_tokens ?? 0
      },
      latencyMs: Date.now() - start
    }
  }

  async *stream(request: CompletionRequest): AsyncIterable<StreamChunk> {
    const messages = this.buildMessages(request)
    const tools = this.buildTools(request)

    const stream = await this.client.chat.completions.create({
      model: request.model ?? this.model,
      messages,
      max_tokens: request.maxTokens,
      temperature: request.temperature,
      top_p: request.topP,
      stop: request.stopSequences,
      tools: tools && tools.length > 0 ? tools : undefined,
      tool_choice: request.toolChoice
        ? this.mapToolChoice(request.toolChoice)
        : undefined,
      stream: true
    })

    const id = randomUUID()
    const toolCallBuffers = new Map<number, { id: string; name: string; args: string }>()

    for await (const chunk of stream) {
      const choice = chunk.choices[0]
      if (!choice) continue

      const delta = choice.delta

      // Text content
      if (delta.content) {
        yield { id, type: 'content', content: delta.content }
      }

      // Tool call deltas
      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index

          if (tc.id) {
            // New tool call starting
            toolCallBuffers.set(idx, {
              id: tc.id,
              name: tc.function?.name ?? '',
              args: tc.function?.arguments ?? ''
            })
            yield {
              id,
              type: 'tool_call_start',
              toolCall: { id: tc.id, name: tc.function?.name }
            }
          } else {
            // Delta for existing tool call
            const buf = toolCallBuffers.get(idx)
            if (buf && tc.function?.arguments) {
              buf.args += tc.function.arguments
              yield {
                id,
                type: 'tool_call_delta',
                toolCall: { argumentsDelta: tc.function.arguments }
              }
            }
          }
        }
      }

      // Finish
      if (choice.finish_reason) {
        // End all pending tool calls
        for (const [, buf] of toolCallBuffers) {
          yield { id, type: 'tool_call_end', toolCall: { id: buf.id } }
        }
        toolCallBuffers.clear()

        if (chunk.usage) {
          yield {
            id,
            type: 'done',
            usage: {
              inputTokens: chunk.usage.prompt_tokens,
              outputTokens: chunk.usage.completion_tokens,
              totalTokens: chunk.usage.total_tokens
            }
          }
        }
      }
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now()
    try {
      await this.client.chat.completions.create({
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

  async embed(texts: string[]): Promise<number[][]> {
    const response = await this.client.embeddings.create({
      model: 'text-embedding-3-small',
      input: texts
    })
    return response.data.map(d => d.embedding)
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  private buildMessages(request: CompletionRequest): OpenAI.ChatCompletionMessageParam[] {
    const messages: OpenAI.ChatCompletionMessageParam[] = []

    if (request.systemPrompt) {
      messages.push({ role: 'system', content: request.systemPrompt })
    }

    for (const m of request.messages) {
      if (m.role === 'tool') {
        messages.push({
          role: 'tool',
          content: m.content,
          tool_call_id: m.toolCallId ?? ''
        })
      } else {
        messages.push({
          role: m.role as 'system' | 'user' | 'assistant',
          content: m.content
        })
      }
    }

    return messages
  }

  private buildTools(request: CompletionRequest): OpenAI.ChatCompletionTool[] | undefined {
    if (!request.tools || request.tools.length === 0) return undefined
    return request.tools.map(t => ({
      type: 'function' as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema as Record<string, unknown>
      }
    }))
  }

  private mapToolChoice(
    choice: CompletionRequest['toolChoice']
  ): OpenAI.ChatCompletionToolChoiceOption | undefined {
    if (!choice) return undefined
    if (choice === 'auto') return 'auto'
    if (choice === 'none') return 'none'
    if (choice === 'required') return 'required'
    if (typeof choice === 'object' && 'name' in choice) {
      return { type: 'function', function: { name: choice.name } }
    }
    return undefined
  }

  private mapFinishReason(reason: string | null): CompletionResponse['finishReason'] {
    switch (reason) {
      case 'stop': return 'stop'
      case 'length': return 'length'
      case 'tool_calls': return 'tool_calls'
      case 'content_filter': return 'content_filter'
      default: return 'stop'
    }
  }
}
