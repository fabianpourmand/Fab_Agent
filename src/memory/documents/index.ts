/**
 * Document Knowledge Base Module
 *
 * Provides document processing, chunking, and knowledge base functionality
 * for PDF, DOCX, XLSX, and text files.
 *
 * @module memory/documents
 */

// =============================================================================
// Main Classes
// =============================================================================

export {
  DocumentProcessor,
  DocumentKnowledgeBase,
  createDocumentProcessor,
  createDocumentKnowledgeBase,
  registerDocumentServices
} from './document.processor.js'

// =============================================================================
// Types
// =============================================================================

export type {
  DocumentChunk,
  DocumentChunkMetadata,
  DocumentInfo,
  DocumentSearchResult,
  SupportedMimeType
} from './document.processor.js'

// =============================================================================
// Schemas (for runtime validation)
// =============================================================================

export {
  DocumentChunkSchema,
  DocumentChunkMetadataSchema,
  DocumentInfoSchema,
  DocumentSearchResultSchema,
  SUPPORTED_MIME_TYPES
} from './document.processor.js'

// =============================================================================
// DI Tokens
// =============================================================================

export {
  DOCUMENT_PROCESSOR_TOKEN,
  DOCUMENT_KNOWLEDGE_BASE_TOKEN
} from './document.processor.js'
