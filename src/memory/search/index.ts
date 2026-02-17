/**
 * Memory Search Module
 *
 * Provides vector search capabilities through embedding providers
 * and hybrid search combining keyword (FTS5) and semantic (vector) search.
 *
 * @module memory/search
 */

// =============================================================================
// Embedding Providers
// =============================================================================
export {
  // Interfaces
  type IEmbeddingProvider,

  // OpenAI Provider
  OpenAIEmbeddingProvider,
  type OpenAIEmbeddingModel,
  type OpenAIEmbeddingConfig,
  OpenAIEmbeddingConfigSchema,
  OPENAI_MODEL_DIMENSIONS,

  // Ollama Provider
  OllamaEmbeddingProvider,
  type OllamaEmbeddingConfig,
  OllamaEmbeddingConfigSchema,

  // Factory
  EmbeddingProviderFactory,
  type EmbeddingProviderType,
  type EmbeddingProviderFactoryConfig,

  // DI Registration
  EMBEDDING_PROVIDER_TOKEN,
  registerEmbeddingProvider,
  getEmbeddingProviderFactory,
  getEmbeddingProvider,
} from './embedding.provider.js'

// =============================================================================
// Hybrid Search
// =============================================================================
export {
  // Service
  HybridSearchService,
  createHybridSearchService,

  // Tokens
  HYBRID_SEARCH_TOKEN,
  SQLITE_STORE_TOKEN,

  // Schemas
  HybridSearchOptionsSchema,
  HybridSearchQuerySchema,

  // Utility functions
  cosineSimilarity,
  normalizeCosineSimilarity,

  // DI Registration
  registerHybridSearch,
  getHybridSearchService,
} from './hybrid.search.js'

// =============================================================================
// Types
// =============================================================================
export type {
  // Store interface
  ISQLiteStore,

  // Options
  FTSSearchOptions,
  VectorSearchOptions,
  HybridSearchOptions,

  // Results
  FTSSearchResult,
  VectorSearchResult,
  HybridSearchQuery,
} from './hybrid.search.js'
