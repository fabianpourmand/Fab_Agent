/**
 * Embedding Providers for Vector Search
 *
 * Provides embedding generation through OpenAI and Ollama APIs.
 * Supports multiple models with configurable dimensions.
 */

import 'reflect-metadata'
import { z } from 'zod'
import { injectable, singleton, container } from 'tsyringe'
import { createProviderLogger, type Logger } from '../../observability/logger.js'
import { ProviderError, ConfigurationError, ErrorCode } from '../../core/errors/index.js'

// =============================================================================
// Types and Interfaces
// =============================================================================

/**
 * Embedding provider interface for generating vector embeddings
 */
export interface IEmbeddingProvider {
  /**
   * Provider name
   */
  readonly name: string

  /**
   * Embedding dimensions for this provider/model
   */
  readonly dimensions: number

  /**
   * Generate embeddings for multiple texts
   * @param texts - Array of texts to embed
   * @returns Array of embedding vectors
   */
  embed(texts: string[]): Promise<number[][]>

  /**
   * Generate embedding for a single text
   * @param text - Text to embed
   * @returns Embedding vector
   */
  embedSingle(text: string): Promise<number[]>
}

/**
 * OpenAI embedding model types
 */
export type OpenAIEmbeddingModel = 'text-embedding-3-small' | 'text-embedding-3-large' | 'text-embedding-ada-002'

/**
 * Model dimensions mapping
 */
export const OPENAI_MODEL_DIMENSIONS: Record<OpenAIEmbeddingModel, number> = {
  'text-embedding-3-small': 1536,
  'text-embedding-3-large': 3072,
  'text-embedding-ada-002': 1536,
}

// =============================================================================
// Configuration Schemas
// =============================================================================

export const OpenAIEmbeddingConfigSchema = z.object({
  apiKey: z.string().min(1, 'OpenAI API key is required'),
  model: z.enum(['text-embedding-3-small', 'text-embedding-3-large', 'text-embedding-ada-002'])
    .default('text-embedding-3-small'),
  baseUrl: z.string().url().optional(),
  maxRetries: z.number().int().min(0).max(10).default(3),
  timeout: z.number().int().min(1000).max(120000).default(30000),
  batchSize: z.number().int().min(1).max(2048).default(100),
})

export type OpenAIEmbeddingConfig = z.infer<typeof OpenAIEmbeddingConfigSchema>

export const OllamaEmbeddingConfigSchema = z.object({
  host: z.string().url().default('http://localhost:11434'),
  model: z.string().min(1).default('nomic-embed-text'),
  dimensions: z.number().int().min(1).default(768),
  maxRetries: z.number().int().min(0).max(10).default(3),
  timeout: z.number().int().min(1000).max(120000).default(30000),
})

export type OllamaEmbeddingConfig = z.infer<typeof OllamaEmbeddingConfigSchema>

// =============================================================================
// Injection Tokens
// =============================================================================

export const EMBEDDING_PROVIDER_TOKEN = Symbol('EmbeddingProvider')

// =============================================================================
// OpenAI Embedding Provider
// =============================================================================

@injectable()
export class OpenAIEmbeddingProvider implements IEmbeddingProvider {
  public readonly name: string = 'openai'
  public readonly dimensions: number

  private readonly config: OpenAIEmbeddingConfig
  private readonly logger: Logger
  private client: import('openai').default | null = null

  constructor(config: OpenAIEmbeddingConfig) {
    const validated = OpenAIEmbeddingConfigSchema.parse(config)
    this.config = validated
    this.dimensions = OPENAI_MODEL_DIMENSIONS[validated.model]
    this.logger = createProviderLogger('openai-embedding')
  }

  private async getClient(): Promise<import('openai').default> {
    if (!this.client) {
      const OpenAI = (await import('openai')).default
      this.client = new OpenAI({
        apiKey: this.config.apiKey,
        baseURL: this.config.baseUrl,
        timeout: this.config.timeout,
        maxRetries: this.config.maxRetries,
      })
    }
    return this.client
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return []
    }

    const client = await this.getClient()
    const embeddings: number[][] = []
    const batchSize = this.config.batchSize

    this.logger.debug({ textCount: texts.length, batchSize }, 'Generating embeddings for batch')

    // Process in batches to respect API limits
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize)
      const batchEmbeddings = await this.processBatch(client, batch)
      embeddings.push(...batchEmbeddings)
    }

    this.logger.info({ textCount: texts.length, model: this.config.model }, 'Generated embeddings')
    return embeddings
  }

  async embedSingle(text: string): Promise<number[]> {
    const results = await this.embed([text])
    return results[0]
  }

  private async processBatch(
    client: import('openai').default,
    texts: string[]
  ): Promise<number[][]> {
    try {
      const response = await client.embeddings.create({
        model: this.config.model,
        input: texts,
        encoding_format: 'float',
      })

      // Sort by index to ensure correct order
      const sorted = response.data.sort((a, b) => a.index - b.index)
      return sorted.map((item) => item.embedding)
    } catch (error) {
      this.handleOpenAIError(error)
      throw error // Re-throw after handling
    }
  }

  private handleOpenAIError(error: unknown): never {
    // Dynamic import means we need to check error properties directly
    const err = error as { status?: number; code?: string; message?: string; headers?: Record<string, string> }

    if (err.status === 429) {
      const retryAfter = err.headers?.['retry-after']
        ? parseInt(err.headers['retry-after'], 10)
        : undefined

      this.logger.warn({ retryAfter }, 'OpenAI rate limited')
      throw ProviderError.rateLimited('openai', retryAfter)
    }

    if (err.status === 401) {
      this.logger.error('OpenAI authentication failed')
      throw ProviderError.authFailed('openai', 'Invalid API key')
    }

    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || err.code === 'ETIMEDOUT') {
      this.logger.error({ error: err }, 'OpenAI network error')
      throw ProviderError.networkError('openai', error instanceof Error ? error : new Error(String(error)))
    }

    this.logger.error({ error: err }, 'OpenAI embedding error')
    throw new ProviderError(`OpenAI embedding failed: ${err.message || 'Unknown error'}`, {
      code: ErrorCode.PROVIDER_ERROR,
      provider: 'openai',
      model: this.config.model,
      cause: error instanceof Error ? error : undefined,
    })
  }
}

// =============================================================================
// Ollama Embedding Provider
// =============================================================================

@injectable()
export class OllamaEmbeddingProvider implements IEmbeddingProvider {
  public readonly name: string = 'ollama'
  public readonly dimensions: number

  private readonly config: OllamaEmbeddingConfig
  private readonly logger: Logger
  private client: import('ollama').Ollama | null = null

  constructor(config: OllamaEmbeddingConfig) {
    const validated = OllamaEmbeddingConfigSchema.parse(config)
    this.config = validated
    this.dimensions = validated.dimensions
    this.logger = createProviderLogger('ollama-embedding')
  }

  private async getClient(): Promise<import('ollama').Ollama> {
    if (!this.client) {
      const { Ollama } = await import('ollama')
      this.client = new Ollama({
        host: this.config.host,
      })
    }
    return this.client
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return []
    }

    const client = await this.getClient()
    const embeddings: number[][] = []

    this.logger.debug({ textCount: texts.length }, 'Generating embeddings with Ollama')

    // Ollama processes one at a time
    for (const text of texts) {
      const embedding = await this.embedWithRetry(client, text)
      embeddings.push(embedding)
    }

    this.logger.info({ textCount: texts.length, model: this.config.model }, 'Generated embeddings')
    return embeddings
  }

  async embedSingle(text: string): Promise<number[]> {
    const client = await this.getClient()
    return this.embedWithRetry(client, text)
  }

  private async embedWithRetry(
    client: import('ollama').Ollama,
    text: string,
    attempt: number = 0
  ): Promise<number[]> {
    try {
      const response = await client.embed({
        model: this.config.model,
        input: text,
      })

      return response.embeddings[0]
    } catch (error) {
      const err = error as { code?: string; message?: string }

      // Check for connection errors
      if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
        this.logger.error({ host: this.config.host }, 'Ollama connection failed')
        throw new ProviderError(`Failed to connect to Ollama at ${this.config.host}`, {
          code: ErrorCode.PROVIDER_NETWORK_ERROR,
          provider: 'ollama',
          model: this.config.model,
          cause: error instanceof Error ? error : undefined,
        })
      }

      // Retry on temporary errors
      if (attempt < this.config.maxRetries) {
        const delay = Math.min(1000 * Math.pow(2, attempt), 10000)
        this.logger.warn({ attempt, delay }, 'Retrying Ollama embedding')
        await this.sleep(delay)
        return this.embedWithRetry(client, text, attempt + 1)
      }

      this.logger.error({ error: err }, 'Ollama embedding error')
      throw new ProviderError(`Ollama embedding failed: ${err.message || 'Unknown error'}`, {
        code: ErrorCode.PROVIDER_ERROR,
        provider: 'ollama',
        model: this.config.model,
        cause: error instanceof Error ? error : undefined,
      })
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }
}

// =============================================================================
// Embedding Provider Factory
// =============================================================================

export type EmbeddingProviderType = 'openai' | 'ollama'

export interface EmbeddingProviderFactoryConfig {
  type: EmbeddingProviderType
  openai?: Partial<OpenAIEmbeddingConfig>
  ollama?: Partial<OllamaEmbeddingConfig>
}

/**
 * Factory for creating embedding providers
 */
@singleton()
@injectable()
export class EmbeddingProviderFactory {
  private readonly logger: Logger
  private providers: Map<string, IEmbeddingProvider> = new Map()

  constructor() {
    this.logger = createProviderLogger('embedding-factory')
  }

  /**
   * Create an embedding provider by type
   * @param config - Provider configuration
   * @returns Embedding provider instance
   */
  create(config: EmbeddingProviderFactoryConfig): IEmbeddingProvider {
    const cacheKey = this.getCacheKey(config)

    // Return cached provider if available
    const cached = this.providers.get(cacheKey)
    if (cached) {
      this.logger.debug({ type: config.type }, 'Returning cached embedding provider')
      return cached
    }

    let provider: IEmbeddingProvider

    switch (config.type) {
      case 'openai':
        provider = this.createOpenAI(config.openai)
        break
      case 'ollama':
        provider = this.createOllama(config.ollama)
        break
      default:
        throw new ConfigurationError(`Unknown embedding provider type: ${config.type}`, {
          code: ErrorCode.CONFIGURATION_INVALID,
          configKey: 'embedding.type',
        })
    }

    this.providers.set(cacheKey, provider)
    this.logger.info({ type: config.type, dimensions: provider.dimensions }, 'Created embedding provider')

    return provider
  }

  /**
   * Create an OpenAI embedding provider
   * @param config - OpenAI configuration
   * @returns OpenAI embedding provider
   */
  createOpenAI(config?: Partial<OpenAIEmbeddingConfig>): OpenAIEmbeddingProvider {
    const apiKey = config?.apiKey || process.env.OPENAI_API_KEY

    if (!apiKey) {
      throw ConfigurationError.envMissing('OPENAI_API_KEY')
    }

    return new OpenAIEmbeddingProvider({
      ...config,
      apiKey,
      model: config?.model ?? 'text-embedding-3-small',
      maxRetries: config?.maxRetries ?? 3,
      timeout: config?.timeout ?? 30000,
      batchSize: config?.batchSize ?? 100,
    })
  }

  /**
   * Create an Ollama embedding provider
   * @param config - Ollama configuration
   * @returns Ollama embedding provider
   */
  createOllama(config?: Partial<OllamaEmbeddingConfig>): OllamaEmbeddingProvider {
    return new OllamaEmbeddingProvider({
      host: config?.host ?? process.env.OLLAMA_HOST ?? 'http://localhost:11434',
      model: config?.model ?? process.env.OLLAMA_EMBEDDING_MODEL ?? 'nomic-embed-text',
      dimensions: config?.dimensions ?? 768,
      maxRetries: config?.maxRetries ?? 3,
      timeout: config?.timeout ?? 30000,
    })
  }

  /**
   * Get a provider from cache by type
   * @param type - Provider type
   * @returns Cached provider or undefined
   */
  getCached(type: EmbeddingProviderType): IEmbeddingProvider | undefined {
    for (const [key, provider] of this.providers) {
      if (key.startsWith(type)) {
        return provider
      }
    }
    return undefined
  }

  /**
   * Clear cached providers
   */
  clearCache(): void {
    this.providers.clear()
    this.logger.debug('Cleared embedding provider cache')
  }

  private getCacheKey(config: EmbeddingProviderFactoryConfig): string {
    switch (config.type) {
      case 'openai':
        return `openai:${config.openai?.model ?? 'text-embedding-3-small'}`
      case 'ollama':
        return `ollama:${config.ollama?.model ?? 'nomic-embed-text'}:${config.ollama?.host ?? 'localhost'}`
      default:
        return config.type
    }
  }
}

// =============================================================================
// DI Registration
// =============================================================================

/**
 * Register embedding providers with the DI container
 * @param defaultConfig - Default configuration for the provider
 */
export function registerEmbeddingProvider(defaultConfig?: EmbeddingProviderFactoryConfig): void {
  // Register the factory
  container.registerSingleton(EmbeddingProviderFactory)

  // If default config provided, register a default provider
  if (defaultConfig) {
    const factory = container.resolve(EmbeddingProviderFactory)
    const provider = factory.create(defaultConfig)
    container.register(EMBEDDING_PROVIDER_TOKEN, { useValue: provider })
  }
}

/**
 * Get the embedding provider factory from the container
 */
export function getEmbeddingProviderFactory(): EmbeddingProviderFactory {
  return container.resolve(EmbeddingProviderFactory)
}

/**
 * Get the default embedding provider from the container
 * @throws Error if no default provider is registered
 */
export function getEmbeddingProvider(): IEmbeddingProvider {
  try {
    return container.resolve<IEmbeddingProvider>(EMBEDDING_PROVIDER_TOKEN)
  } catch {
    throw new ConfigurationError('No default embedding provider registered. Call registerEmbeddingProvider() first.', {
      code: ErrorCode.CONFIGURATION_MISSING,
      configKey: 'embedding.provider',
    })
  }
}
