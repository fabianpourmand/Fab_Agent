/**
 * Ollama Local Provider
 *
 * Implements IProvider for local LLMs via Ollama.
 * Supports streaming, function calling (for capable models), and local embeddings.
 */

import { Ollama, type ChatRequest, type Message } from 'ollama'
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

export interface OllamaProviderConfig {
  model?: string
  host?: string
  /** Embedding model (defaults to same model) */
  embeddingModel?: string
  timeout?: number
}

const DEFAULT_MODEL = 'mistral'
const DEFAULT_HOST = 'http://localhost:11434'

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

// =============================================================================
// PROVIDER
// =============================================================================

export class OllamaProvider implements IProvider {
  readonly name = 'ollama'
  readonly priority = 10  // Lowest priority (local fallback)
  readonly model: string
  readonly capabilities: ProviderCapability[] = [
    ProviderCapability.COMPLETION,
    ProviderCapability.STREAMING,
    ProviderCapability.EMBEDDINGS
  ]

  private client: Ollama
  private config: Required<OllamaProviderConfig>

  constructor(config: OllamaProviderConfig = {}) {
    this.config = {
      model: config.model ?? DEFAULT_MODEL,
      host: config.host ?? DEFAULT_HOST,
      embeddingModel: config.embeddingModel ?? config.model ?? DEFAULT_MODEL,
      timeout: config.timeout ?? 120_000  // Local models can be slow
    }
    this.model = this.config.model
    this.client = new Ollama({ host: this.config.host })
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const start = Date.now()
    const id = randomUUID()

    const messages = this.buildMessages(request)
    const tools = this.buildTools(request)

    const chatRequest: ChatRequest & { stream: false } = {
      model: request.model ?? this.model,
      messages,
      stream: false,
      options: {
        num_predict: request.maxTokens,
        temperature: request.temperature,
        top_p: request.topP,
        stop: request.stopSequences
      }
    }

    if (tools && tools.length > 0) {
      chatRequest.tools = tools
    }

    const response = await this.client.chat(chatRequest)

    const content = response.message.content ?? ''

    // Extract tool calls if present
    const toolCalls = response.message.tool_calls?.map(tc => ({
      id: randomUUID(),
      name: tc.function.name,
      arguments: tc.function.arguments as Record<string, unknown>
    }))

    const inputTokens = response.prompt_eval_count ?? estimateTokens(messages.map(m => m.content).join(' '))
    const outputTokens = response.eval_count ?? estimateTokens(content)

    return {
      id,
      model: response.model,
      content,
      toolCalls: toolCalls && toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: response.done ? 'stop' : 'length',
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens
      },
      latencyMs: Date.now() - start
    }
  }

  async *stream(request: CompletionRequest): AsyncIterable<StreamChunk> {
    const id = randomUUID()
    const messages = this.buildMessages(request)

    const streamResponse = await this.client.chat({
      model: request.model ?? this.model,
      messages,
      stream: true,
      options: {
        num_predict: request.maxTokens,
        temperature: request.temperature,
        top_p: request.topP,
        stop: request.stopSequences
      }
    })

    let totalInputTokens = 0
    let totalOutputTokens = 0

    for await (const chunk of streamResponse) {
      if (chunk.message?.content) {
        yield { id, type: 'content', content: chunk.message.content }
      }

      if (chunk.done) {
        totalInputTokens = chunk.prompt_eval_count ?? 0
        totalOutputTokens = chunk.eval_count ?? 0
        yield {
          id,
          type: 'done',
          usage: {
            inputTokens: totalInputTokens,
            outputTokens: totalOutputTokens,
            totalTokens: totalInputTokens + totalOutputTokens
          }
        }
      }
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now()
    try {
      // Check if Ollama is running and the model is available
      const models = await this.client.list()
      const modelAvailable = models.models.some(
        m => m.name === this.model || m.name.startsWith(this.model.split(':')[0])
      )

      if (!modelAvailable) {
        return {
          status: HealthStatus.DEGRADED,
          latencyMs: Date.now() - start,
          lastChecked: new Date(),
          message: `Model "${this.model}" not found. Available: ${models.models.map(m => m.name).join(', ')}`
        }
      }

      return {
        status: HealthStatus.HEALTHY,
        latencyMs: Date.now() - start,
        lastChecked: new Date(),
        details: { availableModels: models.models.map(m => m.name) }
      }
    } catch (error) {
      return {
        status: HealthStatus.UNHEALTHY,
        latencyMs: Date.now() - start,
        lastChecked: new Date(),
        message: error instanceof Error ? error.message : 'Ollama not reachable'
      }
    }
  }

  async countTokens(text: string): Promise<number> {
    return estimateTokens(text)
  }

  async embed(texts: string[]): Promise<number[][]> {
    const results: number[][] = []
    for (const text of texts) {
      const response = await this.client.embed({
        model: this.config.embeddingModel,
        input: text
      })
      results.push(response.embeddings[0])
    }
    return results
  }

  /**
   * Pull a model from Ollama registry
   */
  async pullModel(modelName: string): Promise<void> {
    await this.client.pull({ model: modelName, stream: false })
  }

  /**
   * List available local models
   */
  async listModels(): Promise<string[]> {
    const response = await this.client.list()
    return response.models.map(m => m.name)
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  private buildMessages(request: CompletionRequest): Message[] {
    const messages: Message[] = []

    const systemPrompt = request.systemPrompt ??
      request.messages.find(m => m.role === 'system')?.content

    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt })
    }

    for (const m of request.messages.filter(msg => msg.role !== 'system')) {
      messages.push({
        role: m.role as 'user' | 'assistant' | 'tool',
        content: m.content
      })
    }

    return messages
  }

  private buildTools(request: CompletionRequest): Array<{
    type: 'function'
    function: { name: string; description: string; parameters: Record<string, unknown> }
  }> | undefined {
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
}
