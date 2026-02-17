/**
 * Document Knowledge Base Processor
 *
 * Handles extraction and semantic chunking of PDF, DOCX, and XLSX files.
 * Provides a knowledge base for storing and searching documents.
 *
 * @module memory/documents/document.processor
 */

import 'reflect-metadata'
import { singleton, inject, injectable } from 'tsyringe'
import { z } from 'zod'
import type { Logger } from 'pino'
import * as fs from 'fs/promises'
import * as path from 'path'
import * as crypto from 'crypto'

import { getLoggerFactory } from '../../observability/logger.js'
import { type IMemory, type MemoryOptions } from '../../core/container.js'
import { FabAgentError, ErrorCode } from '../../core/errors/index.js'

// =============================================================================
// Types and Zod Schemas
// =============================================================================

/**
 * Document chunk metadata schema
 */
export const DocumentChunkMetadataSchema = z.object({
  pageNumber: z.number().int().nonnegative().optional(),
  section: z.string().optional(),
  createdAt: z.date()
})

export type DocumentChunkMetadata = z.infer<typeof DocumentChunkMetadataSchema>

/**
 * Document chunk schema
 */
export const DocumentChunkSchema = z.object({
  id: z.string(),
  content: z.string(),
  documentId: z.string(),
  documentName: z.string(),
  mimeType: z.string(),
  chunkIndex: z.number().int().nonnegative(),
  totalChunks: z.number().int().positive(),
  metadata: DocumentChunkMetadataSchema
})

export type DocumentChunk = z.infer<typeof DocumentChunkSchema>

/**
 * Document info schema
 */
export const DocumentInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  filePath: z.string().optional(),
  chunkCount: z.number().int().nonnegative(),
  workspaceId: z.string().optional(),
  createdAt: z.date(),
  updatedAt: z.date()
})

export type DocumentInfo = z.infer<typeof DocumentInfoSchema>

/**
 * Document search result schema
 */
export const DocumentSearchResultSchema = z.object({
  chunk: DocumentChunkSchema,
  score: z.number().min(0).max(1),
  highlights: z.array(z.string()).optional()
})

export type DocumentSearchResult = z.infer<typeof DocumentSearchResultSchema>

/**
 * Supported MIME types
 */
export const SUPPORTED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/plain',
  'text/markdown'
] as const

export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number]

/**
 * File extension to MIME type mapping
 */
const EXTENSION_TO_MIME: Record<string, SupportedMimeType> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.txt': 'text/plain',
  '.md': 'text/markdown'
}

// =============================================================================
// Constants
// =============================================================================

/** Target tokens per chunk (roughly 4 chars per token) */
const TARGET_CHUNK_TOKENS = 512
const CHARS_PER_TOKEN = 4
const TARGET_CHUNK_SIZE = TARGET_CHUNK_TOKENS * CHARS_PER_TOKEN

/** Overlap tokens */
const OVERLAP_TOKENS = 50
const OVERLAP_SIZE = OVERLAP_TOKENS * CHARS_PER_TOKEN

// =============================================================================
// DI Tokens
// =============================================================================

export const DOCUMENT_PROCESSOR_TOKEN = Symbol('DocumentProcessor')
export const DOCUMENT_KNOWLEDGE_BASE_TOKEN = Symbol('DocumentKnowledgeBase')

// =============================================================================
// Document Processor
// =============================================================================

/**
 * DocumentProcessor handles extraction of text from various document formats
 * and semantic chunking for knowledge base storage.
 */
@singleton()
@injectable()
export class DocumentProcessor {
  private readonly logger: Logger

  constructor() {
    this.logger = getLoggerFactory().createChild({ component: 'DocumentProcessor' })
    this.logger.info('DocumentProcessor initialized')
  }

  /**
   * Get list of supported MIME types
   */
  getSupportedMimeTypes(): string[] {
    return [...SUPPORTED_MIME_TYPES]
  }

  /**
   * Check if a MIME type is supported
   */
  isMimeTypeSupported(mimeType: string): boolean {
    return SUPPORTED_MIME_TYPES.includes(mimeType as SupportedMimeType)
  }

  /**
   * Get MIME type from file extension
   */
  getMimeTypeFromExtension(filePath: string): SupportedMimeType | null {
    const ext = path.extname(filePath).toLowerCase()
    return EXTENSION_TO_MIME[ext] ?? null
  }

  /**
   * Process a file from disk
   */
  async processFile(filePath: string): Promise<DocumentChunk[]> {
    this.logger.debug({ filePath }, 'Processing file')

    const absolutePath = path.resolve(filePath)
    const filename = path.basename(absolutePath)

    // Check file exists
    try {
      await fs.access(absolutePath)
    } catch {
      throw new FabAgentError(`File not found: ${filePath}`, {
        code: ErrorCode.MEMORY_NOT_FOUND,
        details: { filePath }
      })
    }

    // Determine MIME type
    const mimeType = this.getMimeTypeFromExtension(absolutePath)
    if (!mimeType) {
      throw new FabAgentError(`Unsupported file type: ${path.extname(absolutePath)}`, {
        code: ErrorCode.VALIDATION_INVALID_TYPE,
        details: { filePath, extension: path.extname(absolutePath) }
      })
    }

    // Read file
    const buffer = await fs.readFile(absolutePath)

    return this.processBuffer(buffer, mimeType, filename)
  }

  /**
   * Process a buffer with known MIME type
   */
  async processBuffer(
    buffer: Buffer,
    mimeType: string,
    filename: string
  ): Promise<DocumentChunk[]> {
    this.logger.debug({ mimeType, filename, bufferSize: buffer.length }, 'Processing buffer')

    if (!this.isMimeTypeSupported(mimeType)) {
      throw new FabAgentError(`Unsupported MIME type: ${mimeType}`, {
        code: ErrorCode.VALIDATION_INVALID_TYPE,
        details: { mimeType, filename }
      })
    }

    // Generate document ID
    const documentId = this.generateDocumentId(buffer, filename)

    // Extract text based on MIME type
    let text: string
    let pageNumbers: number[] = []

    try {
      switch (mimeType) {
        case 'application/pdf':
          const pdfResult = await this.extractPdf(buffer)
          text = pdfResult.text
          pageNumbers = pdfResult.pageNumbers
          break

        case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
          text = await this.extractDocx(buffer)
          break

        case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
        case 'application/vnd.ms-excel':
          text = await this.extractXlsx(buffer)
          break

        case 'text/plain':
        case 'text/markdown':
          text = buffer.toString('utf-8')
          break

        default:
          throw new FabAgentError(`Unhandled MIME type: ${mimeType}`, {
            code: ErrorCode.VALIDATION_INVALID_TYPE,
            details: { mimeType }
          })
      }
    } catch (error) {
      if (error instanceof FabAgentError) throw error

      this.logger.error({ error, mimeType, filename }, 'Document extraction failed')
      throw new FabAgentError(`Failed to extract content from ${filename}`, {
        code: ErrorCode.MEMORY_RETRIEVE_FAILED,
        details: { mimeType, filename },
        cause: error instanceof Error ? error : undefined
      })
    }

    // Perform semantic chunking
    const chunks = this.semanticChunk(text, {
      documentId,
      documentName: filename,
      mimeType,
      pageNumbers
    })

    this.logger.info(
      { documentId, filename, chunkCount: chunks.length },
      'Document processed successfully'
    )

    return chunks
  }

  /**
   * Extract text from PDF using pdf-parse v2
   */
  private async extractPdf(buffer: Buffer): Promise<{ text: string; pageNumbers: number[] }> {
    // Dynamic import for pdf-parse v2
    const { PDFParse } = await import('pdf-parse')

    // Create parser with buffer data
    const parser = new PDFParse({ data: buffer })

    try {
      // Get text content
      const textResult = await parser.getText()

      // Get page-wise text with page numbers
      const pageNumbers = textResult.pages.map((_page, index: number) => index + 1)

      return {
        text: textResult.text,
        pageNumbers
      }
    } finally {
      // Clean up resources
      await parser.destroy()
    }
  }

  /**
   * Extract text from DOCX using mammoth
   */
  private async extractDocx(buffer: Buffer): Promise<string> {
    const mammoth = await import('mammoth')

    const result = await mammoth.extractRawText({ buffer })

    if (result.messages.length > 0) {
      this.logger.warn({ messages: result.messages }, 'DOCX extraction warnings')
    }

    return result.value
  }

  /**
   * Extract text from XLSX using xlsx
   */
  private async extractXlsx(buffer: Buffer): Promise<string> {
    const XLSX = await import('xlsx')

    const workbook = XLSX.read(buffer, { type: 'buffer' })
    const sheets: string[] = []

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName]
      const csv = XLSX.utils.sheet_to_csv(sheet)
      sheets.push(`=== Sheet: ${sheetName} ===\n${csv}`)
    }

    return sheets.join('\n\n')
  }

  /**
   * Generate a unique document ID based on content hash
   */
  private generateDocumentId(buffer: Buffer, filename: string): string {
    const hash = crypto.createHash('sha256')
    hash.update(buffer)
    hash.update(filename)
    return `doc_${hash.digest('hex').substring(0, 16)}`
  }

  /**
   * Perform semantic chunking with paragraph preservation
   */
  private semanticChunk(
    text: string,
    options: {
      documentId: string
      documentName: string
      mimeType: string
      pageNumbers?: number[]
    }
  ): DocumentChunk[] {
    const { documentId, documentName, mimeType, pageNumbers = [] } = options

    // Normalize whitespace
    const normalizedText = text.replace(/\r\n/g, '\n').trim()

    if (normalizedText.length === 0) {
      return []
    }

    // Split into paragraphs
    const paragraphs = normalizedText.split(/\n\s*\n/)

    const chunks: DocumentChunk[] = []
    let currentContent = ''
    let currentPageNumber = 1
    let chunkIndex = 0

    for (let i = 0; i < paragraphs.length; i++) {
      const paragraph = paragraphs[i].trim()

      if (paragraph.length === 0) continue

      // Check for page break markers (form feed)
      if (paragraph.includes('\f')) {
        const parts = paragraph.split('\f')
        for (let j = 0; j < parts.length; j++) {
          if (j > 0) currentPageNumber++

          const part = parts[j].trim()
          if (part.length > 0) {
            // Process this part
            if (currentContent.length + part.length > TARGET_CHUNK_SIZE) {
              // Create chunk
              if (currentContent.length > 0) {
                chunks.push(this.createChunk({
                  content: currentContent.trim(),
                  documentId,
                  documentName,
                  mimeType,
                  chunkIndex,
                  pageNumber: currentPageNumber
                }))
                chunkIndex++

                // Start new chunk with overlap
                currentContent = this.getOverlapText(currentContent) + ' ' + part
              } else {
                currentContent = part
              }
            } else {
              currentContent += (currentContent.length > 0 ? '\n\n' : '') + part
            }
          }
        }
        continue
      }

      // Check if adding this paragraph exceeds target size
      if (currentContent.length + paragraph.length + 2 > TARGET_CHUNK_SIZE) {
        // If current content is already substantial, create a chunk
        if (currentContent.length >= TARGET_CHUNK_SIZE * 0.5) {
          chunks.push(this.createChunk({
            content: currentContent.trim(),
            documentId,
            documentName,
            mimeType,
            chunkIndex,
            pageNumber: pageNumbers[chunkIndex] ?? currentPageNumber
          }))
          chunkIndex++

          // Start new chunk with overlap from previous
          currentContent = this.getOverlapText(currentContent)
        }

        // Handle very long paragraphs
        if (paragraph.length > TARGET_CHUNK_SIZE) {
          // Split long paragraph by sentences
          const sentences = this.splitIntoSentences(paragraph)
          for (const sentence of sentences) {
            if (currentContent.length + sentence.length > TARGET_CHUNK_SIZE) {
              if (currentContent.length > 0) {
                chunks.push(this.createChunk({
                  content: currentContent.trim(),
                  documentId,
                  documentName,
                  mimeType,
                  chunkIndex,
                  pageNumber: pageNumbers[chunkIndex] ?? currentPageNumber
                }))
                chunkIndex++
                currentContent = this.getOverlapText(currentContent)
              }
            }
            currentContent += (currentContent.length > 0 ? ' ' : '') + sentence
          }
        } else {
          currentContent += (currentContent.length > 0 ? '\n\n' : '') + paragraph
        }
      } else {
        currentContent += (currentContent.length > 0 ? '\n\n' : '') + paragraph
      }
    }

    // Create final chunk
    if (currentContent.trim().length > 0) {
      chunks.push(this.createChunk({
        content: currentContent.trim(),
        documentId,
        documentName,
        mimeType,
        chunkIndex,
        pageNumber: pageNumbers[chunkIndex] ?? currentPageNumber
      }))
    }

    // Update total chunks count
    const totalChunks = chunks.length
    for (const chunk of chunks) {
      chunk.totalChunks = totalChunks
    }

    return chunks
  }

  /**
   * Create a document chunk
   */
  private createChunk(options: {
    content: string
    documentId: string
    documentName: string
    mimeType: string
    chunkIndex: number
    pageNumber?: number
    section?: string
  }): DocumentChunk {
    const { content, documentId, documentName, mimeType, chunkIndex, pageNumber, section } = options

    return {
      id: `${documentId}_chunk_${chunkIndex}`,
      content,
      documentId,
      documentName,
      mimeType,
      chunkIndex,
      totalChunks: 0, // Will be set later
      metadata: {
        pageNumber,
        section,
        createdAt: new Date()
      }
    }
  }

  /**
   * Get overlap text from the end of content
   */
  private getOverlapText(content: string): string {
    if (content.length <= OVERLAP_SIZE) {
      return content
    }

    // Try to find a sentence boundary for cleaner overlap
    const lastPortion = content.substring(content.length - OVERLAP_SIZE * 2)
    const sentenceEnd = lastPortion.lastIndexOf('. ')

    if (sentenceEnd > 0) {
      return lastPortion.substring(sentenceEnd + 2)
    }

    // Fall back to word boundary
    const wordEnd = lastPortion.lastIndexOf(' ')
    if (wordEnd > 0) {
      return lastPortion.substring(wordEnd + 1)
    }

    return content.substring(content.length - OVERLAP_SIZE)
  }

  /**
   * Split text into sentences
   */
  private splitIntoSentences(text: string): string[] {
    // Simple sentence splitting
    const sentences = text.split(/(?<=[.!?])\s+/)
    return sentences.filter(s => s.trim().length > 0)
  }
}

// =============================================================================
// Document Knowledge Base
// =============================================================================

/**
 * DocumentKnowledgeBase manages document storage and search
 */
@singleton()
@injectable()
export class DocumentKnowledgeBase {
  private readonly logger: Logger
  private readonly documents: Map<string, DocumentInfo> = new Map()
  private readonly chunks: Map<string, DocumentChunk[]> = new Map()
  private initialized = false

  constructor(
    @inject(DOCUMENT_PROCESSOR_TOKEN) private readonly processor: DocumentProcessor,
    @inject('Memory') private readonly memory: IMemory | null = null
  ) {
    this.logger = getLoggerFactory().createChild({ component: 'DocumentKnowledgeBase' })
    this.logger.info('DocumentKnowledgeBase constructed')
  }

  /**
   * Initialize the knowledge base
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('DocumentKnowledgeBase already initialized')
      return
    }

    this.logger.info('Initializing DocumentKnowledgeBase...')

    // Load existing documents from memory if available
    if (this.memory) {
      try {
        const storedDocs = await this.memory.get<Map<string, DocumentInfo>>('kb:documents')
        if (storedDocs) {
          for (const [id, info] of Object.entries(storedDocs)) {
            this.documents.set(id, info as DocumentInfo)
          }
        }

        const storedChunks = await this.memory.get<Map<string, DocumentChunk[]>>('kb:chunks')
        if (storedChunks) {
          for (const [id, chunkList] of Object.entries(storedChunks)) {
            this.chunks.set(id, chunkList as DocumentChunk[])
          }
        }

        this.logger.info(
          { documentCount: this.documents.size },
          'Loaded existing documents from memory'
        )
      } catch (error) {
        this.logger.warn({ error }, 'Failed to load existing documents from memory')
      }
    }

    this.initialized = true
    this.logger.info('DocumentKnowledgeBase initialized')
  }

  /**
   * Shutdown the knowledge base
   */
  async shutdown(): Promise<void> {
    this.logger.info('Shutting down DocumentKnowledgeBase...')

    // Persist to memory if available
    await this.persist()

    this.initialized = false
    this.logger.info('DocumentKnowledgeBase shutdown complete')
  }

  /**
   * Check if initialized
   */
  isInitialized(): boolean {
    return this.initialized
  }

  /**
   * Add a document to the knowledge base
   */
  async addDocument(filePath: string, workspaceId?: string): Promise<string> {
    this.logger.debug({ filePath, workspaceId }, 'Adding document to knowledge base')

    // Process the file
    const chunks = await this.processor.processFile(filePath)

    if (chunks.length === 0) {
      throw new FabAgentError('Document is empty or could not be processed', {
        code: ErrorCode.MEMORY_STORE_FAILED,
        details: { filePath }
      })
    }

    const documentId = chunks[0].documentId
    const now = new Date()

    // Create document info
    const docInfo: DocumentInfo = {
      id: documentId,
      name: chunks[0].documentName,
      mimeType: chunks[0].mimeType,
      filePath,
      chunkCount: chunks.length,
      workspaceId,
      createdAt: now,
      updatedAt: now
    }

    // Store document and chunks
    this.documents.set(documentId, docInfo)
    this.chunks.set(documentId, chunks)

    // Persist if memory is available
    await this.persist()

    this.logger.info(
      { documentId, filename: docInfo.name, chunkCount: chunks.length },
      'Document added to knowledge base'
    )

    return documentId
  }

  /**
   * Add document from buffer
   */
  async addDocumentFromBuffer(
    buffer: Buffer,
    mimeType: string,
    filename: string,
    workspaceId?: string
  ): Promise<string> {
    this.logger.debug({ filename, mimeType, workspaceId }, 'Adding document from buffer')

    const chunks = await this.processor.processBuffer(buffer, mimeType, filename)

    if (chunks.length === 0) {
      throw new FabAgentError('Document is empty or could not be processed', {
        code: ErrorCode.MEMORY_STORE_FAILED,
        details: { filename, mimeType }
      })
    }

    const documentId = chunks[0].documentId
    const now = new Date()

    const docInfo: DocumentInfo = {
      id: documentId,
      name: filename,
      mimeType,
      chunkCount: chunks.length,
      workspaceId,
      createdAt: now,
      updatedAt: now
    }

    this.documents.set(documentId, docInfo)
    this.chunks.set(documentId, chunks)

    await this.persist()

    this.logger.info(
      { documentId, filename, chunkCount: chunks.length },
      'Document added from buffer'
    )

    return documentId
  }

  /**
   * Search documents using keyword matching
   * For semantic search, integrate with an embedding provider
   */
  async searchDocuments(query: string, limit = 10): Promise<DocumentSearchResult[]> {
    this.logger.debug({ query, limit }, 'Searching documents')

    const results: DocumentSearchResult[] = []
    const queryLower = query.toLowerCase()
    const queryTerms = queryLower.split(/\s+/).filter(t => t.length > 2)

    // Search through all chunks
    for (const [_documentId, chunks] of this.chunks) {
      for (const chunk of chunks) {
        const contentLower = chunk.content.toLowerCase()

        // Calculate relevance score based on term matches
        let matchCount = 0
        const highlights: string[] = []

        for (const term of queryTerms) {
          if (contentLower.includes(term)) {
            matchCount++

            // Extract highlight context
            const index = contentLower.indexOf(term)
            const start = Math.max(0, index - 30)
            const end = Math.min(chunk.content.length, index + term.length + 30)
            highlights.push('...' + chunk.content.substring(start, end) + '...')
          }
        }

        if (matchCount > 0) {
          const score = matchCount / queryTerms.length

          results.push({
            chunk,
            score,
            highlights: highlights.slice(0, 3) // Limit highlights
          })
        }
      }
    }

    // Sort by score and limit results
    results.sort((a, b) => b.score - a.score)

    this.logger.info(
      { query, resultCount: results.length, limitedTo: limit },
      'Document search completed'
    )

    return results.slice(0, limit)
  }

  /**
   * Search documents within a specific workspace
   */
  async searchInWorkspace(
    query: string,
    workspaceId: string,
    limit = 10
  ): Promise<DocumentSearchResult[]> {
    this.logger.debug({ query, workspaceId, limit }, 'Searching documents in workspace')

    // Get document IDs in workspace
    const workspaceDocIds = new Set<string>()
    for (const [id, doc] of this.documents) {
      if (doc.workspaceId === workspaceId) {
        workspaceDocIds.add(id)
      }
    }

    const results: DocumentSearchResult[] = []
    const queryLower = query.toLowerCase()
    const queryTerms = queryLower.split(/\s+/).filter(t => t.length > 2)

    for (const docId of workspaceDocIds) {
      const chunks = this.chunks.get(docId) ?? []

      for (const chunk of chunks) {
        const contentLower = chunk.content.toLowerCase()
        let matchCount = 0
        const highlights: string[] = []

        for (const term of queryTerms) {
          if (contentLower.includes(term)) {
            matchCount++
            const index = contentLower.indexOf(term)
            const start = Math.max(0, index - 30)
            const end = Math.min(chunk.content.length, index + term.length + 30)
            highlights.push('...' + chunk.content.substring(start, end) + '...')
          }
        }

        if (matchCount > 0) {
          results.push({
            chunk,
            score: matchCount / queryTerms.length,
            highlights: highlights.slice(0, 3)
          })
        }
      }
    }

    results.sort((a, b) => b.score - a.score)

    return results.slice(0, limit)
  }

  /**
   * Remove a document from the knowledge base
   */
  async removeDocument(documentId: string): Promise<boolean> {
    this.logger.debug({ documentId }, 'Removing document')

    const existed = this.documents.has(documentId)

    this.documents.delete(documentId)
    this.chunks.delete(documentId)

    if (existed) {
      await this.persist()
      this.logger.info({ documentId }, 'Document removed from knowledge base')
    }

    return existed
  }

  /**
   * List all documents
   */
  async listDocuments(workspaceId?: string): Promise<DocumentInfo[]> {
    const docs = Array.from(this.documents.values())

    if (workspaceId) {
      return docs.filter(d => d.workspaceId === workspaceId)
    }

    return docs
  }

  /**
   * Get a specific document
   */
  async getDocument(documentId: string): Promise<DocumentInfo | null> {
    return this.documents.get(documentId) ?? null
  }

  /**
   * Get chunks for a document
   */
  async getDocumentChunks(documentId: string): Promise<DocumentChunk[]> {
    return this.chunks.get(documentId) ?? []
  }

  /**
   * Get statistics
   */
  getStats(): {
    documentCount: number
    totalChunks: number
    workspaces: string[]
  } {
    const workspaces = new Set<string>()
    let totalChunks = 0

    for (const doc of this.documents.values()) {
      if (doc.workspaceId) {
        workspaces.add(doc.workspaceId)
      }
      totalChunks += doc.chunkCount
    }

    return {
      documentCount: this.documents.size,
      totalChunks,
      workspaces: Array.from(workspaces)
    }
  }

  /**
   * Persist to memory storage
   */
  private async persist(): Promise<void> {
    if (!this.memory) return

    try {
      // Convert maps to objects for storage
      const docsObj: Record<string, DocumentInfo> = {}
      for (const [id, doc] of this.documents) {
        docsObj[id] = doc
      }

      const chunksObj: Record<string, DocumentChunk[]> = {}
      for (const [id, chunkList] of this.chunks) {
        chunksObj[id] = chunkList
      }

      const options: MemoryOptions = { namespace: 'document_kb' }

      await this.memory.set('kb:documents', docsObj, options)
      await this.memory.set('kb:chunks', chunksObj, options)

      this.logger.debug('Knowledge base persisted to memory')
    } catch (error) {
      this.logger.warn({ error }, 'Failed to persist knowledge base')
    }
  }

  /**
   * Clear all documents
   */
  async clear(): Promise<void> {
    this.documents.clear()
    this.chunks.clear()

    if (this.memory) {
      await this.memory.delete('kb:documents')
      await this.memory.delete('kb:chunks')
    }

    this.logger.info('Knowledge base cleared')
  }
}

// =============================================================================
// Factory Functions
// =============================================================================

/**
 * Create a DocumentProcessor instance
 */
export function createDocumentProcessor(): DocumentProcessor {
  return new DocumentProcessor()
}

/**
 * Create a DocumentKnowledgeBase instance
 */
export function createDocumentKnowledgeBase(
  processor: DocumentProcessor,
  memory?: IMemory
): DocumentKnowledgeBase {
  return new DocumentKnowledgeBase(processor, memory ?? null)
}

// =============================================================================
// DI Registration
// =============================================================================

import { container } from 'tsyringe'

/**
 * Register document services with the DI container
 */
export function registerDocumentServices(): void {
  // Register DocumentProcessor
  container.registerSingleton(DOCUMENT_PROCESSOR_TOKEN, DocumentProcessor)

  // Register DocumentKnowledgeBase
  container.register(DOCUMENT_KNOWLEDGE_BASE_TOKEN, {
    useFactory: (c) => {
      const processor = c.resolve<DocumentProcessor>(DOCUMENT_PROCESSOR_TOKEN)
      const memory = c.isRegistered('Memory') ? c.resolve<IMemory>('Memory') : null
      return new DocumentKnowledgeBase(processor, memory)
    }
  })
}
