/**
 * Gemini Provider (Google)
 *
 * Implements IProvider for Google's Gemini models.
 * Supports streaming, function calling, and vision.
 */

import {
  GoogleGenerativeAI,
  GenerativeModel,
  Content,
  Part,
  FunctionDeclaration,
  FunctionCallingMode,
  FinishReason,
  type GenerateContentResult
} from '@google/generative-ai'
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

export interface GeminiProviderConfig {
  apiKey: string
  model?: string
  maxRetries?: number
  timeout?: number
}

const DEFAULT_MODEL = 'gemini-2.0-flash'

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

// =============================================================================
// PROVIDER
// =============================================================================

export class GeminiProvider implements IProvider {
  readonly name = 'gemini'
  readonly priority = 3
  readonly model: string
  readonly capabilities: ProviderCapability[] = [
    ProviderCapability.COMPLETION,
    ProviderCapability.STREAMING,
    ProviderCapability.FUNCTION_CALLING,
    ProviderCapability.VISION,
    ProviderCapability.EMBEDDINGS
  ]

  private genAI: GoogleGenerativeAI
  private generativeModel: GenerativeModel
  private config: Required<GeminiProviderConfig>

  constructor(config: GeminiProviderConfig) {
    this.config = {
      apiKey: config.apiKey,
      model: config.model ?? DEFAULT_MODEL,
      maxRetries: config.maxRetries ?? 2,
      timeout: config.timeout ?? 30_000
    }
    this.model = this.config.model
    this.genAI = new GoogleGenerativeAI(this.config.apiKey)
    this.generativeModel = this.genAI.getGenerativeModel({ model: this.model })
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const start = Date.now()
    const id = randomUUID()

    const { history, lastUserMessage } = this.buildHistory(request)
    const tools = this.buildTools(request)
    const modelForRequest = this.getModelForRequest(request, tools)

    const chat = modelForRequest.startChat({
      history,
      systemInstruction: request.systemPrompt
        ? { role: 'system', parts: [{ text: request.systemPrompt }] }
        : undefined
    })

    const result: GenerateContentResult = await chat.sendMessage(lastUserMessage)
    const response = result.response

    const textContent = response.text()

    // Extract function calls
    const toolCalls = response.candidates?.[0]?.content?.parts
      ?.filter(p => p.functionCall != null)
      .map(p => ({
        id: randomUUID(),
        name: p.functionCall!.name,
        arguments: p.functionCall!.args as Record<string, unknown>
      }))

    const usageMeta = response.usageMetadata
    const inputTokens = usageMeta?.promptTokenCount ?? estimateTokens(lastUserMessage.toString())
    const outputTokens = usageMeta?.candidatesTokenCount ?? 0

    return {
      id,
      model: this.model,
      content: textContent,
      toolCalls: toolCalls && toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: this.mapFinishReason(response.candidates?.[0]?.finishReason),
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
    const { history, lastUserMessage } = this.buildHistory(request)
    const tools = this.buildTools(request)
    const modelForRequest = this.getModelForRequest(request, tools)

    const chat = modelForRequest.startChat({
      history,
      systemInstruction: request.systemPrompt
        ? { role: 'system', parts: [{ text: request.systemPrompt }] }
        : undefined
    })

    const result = await chat.sendMessageStream(lastUserMessage)

    for await (const chunk of result.stream) {
      const text = chunk.text()
      if (text) {
        yield { id, type: 'content', content: text }
      }
    }

    // Final response for usage info
    const finalResponse = await result.response
    const usageMeta = finalResponse.usageMetadata
    if (usageMeta) {
      yield {
        id,
        type: 'done',
        usage: {
          inputTokens: usageMeta.promptTokenCount ?? 0,
          outputTokens: usageMeta.candidatesTokenCount ?? 0,
          totalTokens: usageMeta.totalTokenCount ?? 0
        }
      }
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now()
    try {
      const chat = this.generativeModel.startChat()
      await chat.sendMessage('ping')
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
    try {
      const result = await this.generativeModel.countTokens(text)
      return result.totalTokens
    } catch {
      return estimateTokens(text)
    }
  }

  async embed(texts: string[]): Promise<number[][]> {
    const embeddingModel = this.genAI.getGenerativeModel({ model: 'text-embedding-004' })
    const results: number[][] = []
    for (const text of texts) {
      const result = await embeddingModel.embedContent(text)
      results.push(result.embedding.values)
    }
    return results
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  private buildHistory(request: CompletionRequest): {
    history: Content[]
    lastUserMessage: string | Part[]
  } {
    const messages = request.messages.filter(m => m.role !== 'system')
    const history: Content[] = []

    // All messages except last go into history
    for (let i = 0; i < messages.length - 1; i++) {
      const m = messages[i]
      history.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })
    }

    const last = messages[messages.length - 1]
    const lastUserMessage = last?.content ?? ''

    return { history, lastUserMessage }
  }

  private buildTools(request: CompletionRequest): FunctionDeclaration[] | undefined {
    if (!request.tools || request.tools.length === 0) return undefined
    return request.tools.map(t => ({
      name: t.name,
      description: t.description,
      parameters: t.inputSchema as unknown as FunctionDeclaration['parameters']
    }))
  }

  private getModelForRequest(
    request: CompletionRequest,
    tools?: FunctionDeclaration[]
  ): GenerativeModel {
    const modelName = request.model ?? this.model
    return this.genAI.getGenerativeModel({
      model: modelName,
      generationConfig: {
        maxOutputTokens: request.maxTokens,
        temperature: request.temperature,
        topP: request.topP,
        stopSequences: request.stopSequences
      },
      tools: tools && tools.length > 0
        ? [{ functionDeclarations: tools }]
        : undefined,
      toolConfig: request.toolChoice
        ? { functionCallingConfig: { mode: this.mapToolChoice(request.toolChoice) } }
        : undefined
    })
  }

  private mapToolChoice(choice: CompletionRequest['toolChoice']): FunctionCallingMode {
    if (!choice || choice === 'auto') return FunctionCallingMode.AUTO
    if (choice === 'none') return FunctionCallingMode.NONE
    if (choice === 'required') return FunctionCallingMode.ANY
    return FunctionCallingMode.AUTO
  }

  private mapFinishReason(reason: FinishReason | undefined): CompletionResponse['finishReason'] {
    if (!reason) return 'stop'
    switch (reason) {
      case FinishReason.STOP: return 'stop'
      case FinishReason.MAX_TOKENS: return 'length'
      case FinishReason.SAFETY: return 'content_filter'
      default: return 'stop'
    }
  }
}
