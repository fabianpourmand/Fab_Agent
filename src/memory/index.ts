/**
 * Memory Module
 *
 * Exports all memory-related services, types, and utilities.
 */

// Solution Memory (Agent Zero pattern)
export * from './solutions/index.js'

// Vector Search and Embedding Providers
export * from './search/index.js'

// Memory Store Implementations (SQLite, InMemory KV, etc.)
export * from './stores/index.js'

// Document Knowledge Base (PDF, DOCX, XLSX)
export * from './documents/index.js'

// Session Compaction Service
export * from './session/index.js'

// AI Memory Consolidation (LLM-powered)
export * from './consolidation/index.js'
