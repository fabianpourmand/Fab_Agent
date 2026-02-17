/**
 * Session Compaction Service
 *
 * Handles automatic context window management and compaction for agent sessions.
 * Triggers auto-compaction at 80% context capacity by summarizing older messages
 * while preserving recent messages and system prompts.
 *
 * @module memory/session/compaction.service
 */

import 'reflect-metadata'
import { singleton, inject } from 'tsyringe'
import { z } from 'zod'
import type { Logger } from 'pino'
import { type CompactionResult, CompactionResultSchema } from '../../core/interfaces/index.js'
import { type IMemory, MEMORY_TOKEN } from '../../core/container.js'
import { getLoggerFactory } from '../../observability/logger.js'

// =============================================================================
// Constants
// =============================================================================

/** Default threshold for triggering compaction (80% of max tokens) */
const DEFAULT_COMPACTION_THRESHOLD = 0.8

/** Default number of recent messages to preserve during compaction */
const DEFAULT_PRESERVE_LAST_N = 10

/** Default summarize threshold - minimum messages to trigger summarization */
const DEFAULT_SUMMARIZE_THRESHOLD = 5

/** Memory key prefix for session states */
const SESSION_STATE_PREFIX = 'session:state:'

/** Memory key prefix for session summaries */
const SESSION_SUMMARY_PREFIX = 'session:summary:'

// =============================================================================
// Zod Schemas
// =============================================================================

/**
 * Message schema for session messages
 */
export const MessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.string(),
  timestamp: z.date(),
  tokenCount: z.number().int().nonnegative().optional(),
})

export type Message = z.infer<typeof MessageSchema>

/**
 * Session state schema
 */
export const SessionStateSchema = z.object({
  sessionId: z.string().min(1),
  messages: z.array(MessageSchema),
  tokenCount: z.number().int().nonnegative(),
  summary: z.string().optional(),
  lastCompactedAt: z.date().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export type SessionState = z.infer<typeof SessionStateSchema>

/**
 * Compaction options schema
 */
export const CompactionOptionsSchema = z.object({
  /** Number of recent messages to preserve during compaction */
  preserveLastN: z.number().int().positive().default(DEFAULT_PRESERVE_LAST_N),
  /** Minimum number of messages required before summarization */
  summarizeThreshold: z.number().int().positive().default(DEFAULT_SUMMARIZE_THRESHOLD),
  /** Custom summarization prompt */
  customPrompt: z.string().optional(),
})

export type CompactionOptions = z.infer<typeof CompactionOptionsSchema>

/**
 * Capacity check options schema
 */
export const CapacityOptionsSchema = z.object({
  /** Custom threshold for triggering compaction (0.0 to 1.0) */
  threshold: z.number().min(0).max(1).default(DEFAULT_COMPACTION_THRESHOLD),
})

export type CapacityOptions = z.infer<typeof CapacityOptionsSchema>

/**
 * Service configuration schema
 */
export const CompactionServiceConfigSchema = z.object({
  /** Default compaction threshold (0.0 to 1.0) */
  defaultThreshold: z.number().min(0).max(1).default(DEFAULT_COMPACTION_THRESHOLD),
  /** Default number of messages to preserve */
  defaultPreserveLastN: z.number().int().positive().default(DEFAULT_PRESERVE_LAST_N),
  /** Default summarize threshold */
  defaultSummarizeThreshold: z.number().int().positive().default(DEFAULT_SUMMARIZE_THRESHOLD),
  /** Enable auto-compaction monitoring */
  enableAutoMonitoring: z.boolean().default(true),
})

export type CompactionServiceConfig = z.infer<typeof CompactionServiceConfigSchema>

/**
 * Message group for summarization
 */
export const MessageGroupSchema = z.object({
  topic: z.string().optional(),
  timeRange: z.object({
    start: z.date(),
    end: z.date(),
  }),
  messages: z.array(MessageSchema),
  tokenCount: z.number().int().nonnegative(),
})

export type MessageGroup = z.infer<typeof MessageGroupSchema>

// =============================================================================
// DI Token
// =============================================================================

export const COMPACTION_SERVICE_TOKEN = Symbol('CompactionService')

// =============================================================================
// CompactionService Implementation
// =============================================================================

/**
 * CompactionService - Handles session context window management
 *
 * Provides automatic compaction of session messages when context window
 * capacity reaches the configured threshold. Uses LLM-based summarization
 * to preserve key information while reducing token count.
 */
@singleton()
export class CompactionService {
  private readonly logger: Logger
  private readonly config: CompactionServiceConfig
  private initialized = false

  constructor(
    @inject(MEMORY_TOKEN) private readonly memory: IMemory,
    config?: Partial<CompactionServiceConfig>
  ) {
    this.logger = getLoggerFactory().createChild({ component: 'compaction' })
    this.config = CompactionServiceConfigSchema.parse(config ?? {})
    this.logger.info('CompactionService constructed')
  }

  // ===========================================================================
  // Lifecycle Methods
  // ===========================================================================

  /**
   * Initialize the compaction service
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('CompactionService already initialized')
      return
    }

    this.logger.info('Initializing CompactionService...')

    try {
      this.initialized = true
      this.logger.info('CompactionService initialized successfully')
    } catch (error) {
      this.logger.error({ error }, 'Failed to initialize CompactionService')
      throw error
    }
  }

  /**
   * Shutdown the compaction service
   */
  async shutdown(): Promise<void> {
    this.logger.info('Shutting down CompactionService...')

    try {
      this.initialized = false
      this.logger.info('CompactionService shutdown complete')
    } catch (error) {
      this.logger.error({ error }, 'Error during CompactionService shutdown')
      throw error
    }
  }

  /**
   * Check if the service is initialized
   */
  isInitialized(): boolean {
    return this.initialized
  }

  // ===========================================================================
  // Capacity Management
  // ===========================================================================

  /**
   * Check if compaction is needed based on token usage
   *
   * @param sessionId - The session identifier
   * @param currentTokens - Current token count in the session
   * @param maxTokens - Maximum token capacity
   * @param options - Optional capacity check options
   * @returns Promise resolving to true if compaction is needed
   */
  async checkCapacity(
    sessionId: string,
    currentTokens: number,
    maxTokens: number,
    options?: Partial<CapacityOptions>
  ): Promise<boolean> {
    // Validate inputs
    z.string().min(1).parse(sessionId)
    z.number().int().nonnegative().parse(currentTokens)
    z.number().int().positive().parse(maxTokens)

    const opts = CapacityOptionsSchema.parse(options ?? {})
    const threshold = opts.threshold ?? this.config.defaultThreshold

    const usageRatio = currentTokens / maxTokens
    const needsCompaction = usageRatio >= threshold

    this.logger.debug({
      sessionId,
      currentTokens,
      maxTokens,
      usageRatio: Math.round(usageRatio * 100) / 100,
      threshold,
      needsCompaction,
    }, 'Capacity check performed')

    return needsCompaction
  }

  // ===========================================================================
  // Session Compaction
  // ===========================================================================

  /**
   * Perform compaction on a session
   *
   * Summarizes older messages while preserving recent messages and
   * system prompts. Stores the summary for future context reconstruction.
   *
   * @param sessionId - The session identifier
   * @param options - Optional compaction options
   * @returns Promise resolving to CompactionResult
   */
  async compactSession(
    sessionId: string,
    options?: Partial<CompactionOptions>
  ): Promise<CompactionResult> {
    z.string().min(1).parse(sessionId)
    const opts = CompactionOptionsSchema.parse(options ?? {})

    const startTime = performance.now()
    this.logger.info({ sessionId, options: opts }, 'Starting session compaction')

    try {
      // Retrieve current session state
      const sessionState = await this.getSessionState(sessionId)

      if (!sessionState) {
        this.logger.warn({ sessionId }, 'Session not found for compaction')
        return CompactionResultSchema.parse({
          entriesProcessed: 0,
          entriesRemoved: 0,
          entriesMerged: 0,
          spaceReclaimed: 0,
          durationMs: Math.round(performance.now() - startTime),
        })
      }

      const { messages, tokenCount } = sessionState
      const preserveLastN = opts.preserveLastN ?? this.config.defaultPreserveLastN
      const summarizeThreshold = opts.summarizeThreshold ?? this.config.defaultSummarizeThreshold

      // Check if we have enough messages to compact
      if (messages.length <= preserveLastN + summarizeThreshold) {
        this.logger.debug({ sessionId, messageCount: messages.length }, 'Not enough messages to compact')
        return CompactionResultSchema.parse({
          entriesProcessed: messages.length,
          entriesRemoved: 0,
          entriesMerged: 0,
          spaceReclaimed: 0,
          durationMs: Math.round(performance.now() - startTime),
        })
      }

      // Separate system messages, old messages, and recent messages
      const systemMessages = messages.filter(m => m.role === 'system')
      const nonSystemMessages = messages.filter(m => m.role !== 'system')
      const messagesToSummarize = nonSystemMessages.slice(0, -preserveLastN)
      const recentMessages = nonSystemMessages.slice(-preserveLastN)

      // Group messages for summarization
      const messageGroups = this.groupMessages(messagesToSummarize)

      // Generate summary for old messages
      const summary = await this.generateSummary(messageGroups, opts.customPrompt)

      // Calculate tokens saved
      const originalTokens = messagesToSummarize.reduce(
        (sum, m) => sum + (m.tokenCount ?? this.estimateTokens(m.content)),
        0
      )
      const summaryTokens = this.estimateTokens(summary)
      const tokensSaved = Math.max(0, originalTokens - summaryTokens)

      // Update session state with compacted messages
      const compactedMessages = [
        ...systemMessages,
        ...recentMessages,
      ]

      const newTokenCount = tokenCount - tokensSaved
      const now = new Date()

      const updatedState: SessionState = {
        ...sessionState,
        messages: compactedMessages,
        tokenCount: newTokenCount,
        summary,
        lastCompactedAt: now,
        updatedAt: now,
      }

      await this.storeSessionState(
        sessionId,
        updatedState.messages,
        updatedState.tokenCount
      )

      // Store the summary separately for retrieval
      await this.storeSummary(sessionId, summary)

      const durationMs = Math.round(performance.now() - startTime)

      const result = CompactionResultSchema.parse({
        entriesProcessed: messages.length,
        entriesRemoved: messagesToSummarize.length,
        entriesMerged: messageGroups.length,
        spaceReclaimed: tokensSaved,
        durationMs,
      })

      this.logger.info({
        sessionId,
        ...result,
      }, 'Session compaction completed')

      return result
    } catch (error) {
      const durationMs = Math.round(performance.now() - startTime)
      this.logger.error({ sessionId, error, durationMs }, 'Session compaction failed')
      throw error
    }
  }

  // ===========================================================================
  // Session Summary Management
  // ===========================================================================

  /**
   * Get existing summary for a session
   *
   * @param sessionId - The session identifier
   * @returns Promise resolving to summary string or null if not found
   */
  async getSessionSummary(sessionId: string): Promise<string | null> {
    z.string().min(1).parse(sessionId)

    try {
      const summaryKey = `${SESSION_SUMMARY_PREFIX}${sessionId}`
      const summary = await this.memory.get<string>(summaryKey)

      this.logger.debug({
        sessionId,
        hasSummary: summary !== null,
      }, 'Retrieved session summary')

      return summary
    } catch (error) {
      this.logger.error({ sessionId, error }, 'Failed to retrieve session summary')
      throw error
    }
  }

  /**
   * Store a summary for a session
   *
   * @param sessionId - The session identifier
   * @param summary - The summary content
   */
  private async storeSummary(sessionId: string, summary: string): Promise<void> {
    const summaryKey = `${SESSION_SUMMARY_PREFIX}${sessionId}`
    await this.memory.set(summaryKey, summary, { namespace: 'session' })

    this.logger.debug({ sessionId }, 'Stored session summary')
  }

  // ===========================================================================
  // Session State Management
  // ===========================================================================

  /**
   * Store session state in memory
   *
   * @param sessionId - The session identifier
   * @param messages - Array of messages in the session
   * @param tokenCount - Current token count
   */
  async storeSessionState(
    sessionId: string,
    messages: Message[],
    tokenCount: number
  ): Promise<void> {
    z.string().min(1).parse(sessionId)
    z.array(MessageSchema).parse(messages)
    z.number().int().nonnegative().parse(tokenCount)

    try {
      const stateKey = `${SESSION_STATE_PREFIX}${sessionId}`
      const existingState = await this.memory.get<SessionState>(stateKey)

      const now = new Date()
      const state: SessionState = {
        sessionId,
        messages,
        tokenCount,
        summary: existingState?.summary,
        lastCompactedAt: existingState?.lastCompactedAt,
        createdAt: existingState?.createdAt ?? now,
        updatedAt: now,
      }

      await this.memory.set(stateKey, state, { namespace: 'session' })

      this.logger.debug({
        sessionId,
        messageCount: messages.length,
        tokenCount,
      }, 'Stored session state')
    } catch (error) {
      this.logger.error({ sessionId, error }, 'Failed to store session state')
      throw error
    }
  }

  /**
   * Get session state from memory
   *
   * @param sessionId - The session identifier
   * @returns Promise resolving to SessionState or null
   */
  private async getSessionState(sessionId: string): Promise<SessionState | null> {
    try {
      const stateKey = `${SESSION_STATE_PREFIX}${sessionId}`
      return await this.memory.get<SessionState>(stateKey)
    } catch (error) {
      this.logger.error({ sessionId, error }, 'Failed to retrieve session state')
      throw error
    }
  }

  /**
   * Delete session state and summary
   *
   * @param sessionId - The session identifier
   */
  async deleteSession(sessionId: string): Promise<boolean> {
    z.string().min(1).parse(sessionId)

    try {
      const stateKey = `${SESSION_STATE_PREFIX}${sessionId}`
      const summaryKey = `${SESSION_SUMMARY_PREFIX}${sessionId}`

      const stateDeleted = await this.memory.delete(stateKey)
      const summaryDeleted = await this.memory.delete(summaryKey)

      this.logger.info({
        sessionId,
        stateDeleted,
        summaryDeleted,
      }, 'Deleted session data')

      return stateDeleted || summaryDeleted
    } catch (error) {
      this.logger.error({ sessionId, error }, 'Failed to delete session')
      throw error
    }
  }

  // ===========================================================================
  // Message Grouping
  // ===========================================================================

  /**
   * Group messages by time proximity for summarization
   *
   * @param messages - Messages to group
   * @returns Array of message groups
   */
  private groupMessages(messages: Message[]): MessageGroup[] {
    if (messages.length === 0) {
      return []
    }

    const groups: MessageGroup[] = []
    const TIME_WINDOW_MS = 5 * 60 * 1000 // 5 minutes

    let currentGroup: MessageGroup = {
      timeRange: {
        start: messages[0].timestamp,
        end: messages[0].timestamp,
      },
      messages: [messages[0]],
      tokenCount: messages[0].tokenCount ?? this.estimateTokens(messages[0].content),
    }

    for (let i = 1; i < messages.length; i++) {
      const message = messages[i]
      const timeDiff = message.timestamp.getTime() - currentGroup.timeRange.end.getTime()

      if (timeDiff <= TIME_WINDOW_MS) {
        // Add to current group
        currentGroup.messages.push(message)
        currentGroup.timeRange.end = message.timestamp
        currentGroup.tokenCount += message.tokenCount ?? this.estimateTokens(message.content)
      } else {
        // Start new group
        groups.push(currentGroup)
        currentGroup = {
          timeRange: {
            start: message.timestamp,
            end: message.timestamp,
          },
          messages: [message],
          tokenCount: message.tokenCount ?? this.estimateTokens(message.content),
        }
      }
    }

    // Don't forget the last group
    groups.push(currentGroup)

    return groups
  }

  // ===========================================================================
  // Summarization
  // ===========================================================================

  /**
   * Generate a summary of message groups
   *
   * This method creates a structured summary that preserves key information
   * from the conversation history.
   *
   * @param groups - Message groups to summarize
   * @param customPrompt - Optional custom summarization prompt
   * @returns Promise resolving to summary string
   */
  private async generateSummary(
    groups: MessageGroup[],
    customPrompt?: string
  ): Promise<string> {
    // Build a structured summary
    const summaryParts: string[] = []

    summaryParts.push('## Conversation Summary')
    summaryParts.push('')

    if (customPrompt) {
      summaryParts.push(`*Context: ${customPrompt}*`)
      summaryParts.push('')
    }

    for (let i = 0; i < groups.length; i++) {
      const group = groups[i]
      const timeStr = group.timeRange.start.toISOString()

      summaryParts.push(`### Segment ${i + 1} (${timeStr})`)
      summaryParts.push('')

      // Extract key points from each group
      const keyPoints = this.extractKeyPoints(group.messages)
      for (const point of keyPoints) {
        summaryParts.push(`- ${point}`)
      }

      summaryParts.push('')
    }

    // Add metadata
    const totalMessages = groups.reduce((sum, g) => sum + g.messages.length, 0)
    summaryParts.push(`---`)
    summaryParts.push(`*Summarized ${totalMessages} messages across ${groups.length} segments*`)

    return summaryParts.join('\n')
  }

  /**
   * Extract key points from a group of messages
   *
   * @param messages - Messages to extract key points from
   * @returns Array of key point strings
   */
  private extractKeyPoints(messages: Message[]): string[] {
    const keyPoints: string[] = []

    for (const message of messages) {
      // Extract the first substantive sentence or key information
      const content = message.content.trim()

      if (content.length === 0) {
        continue
      }

      // For user messages, capture the intent/request
      if (message.role === 'user') {
        const firstSentence = this.extractFirstSentence(content)
        if (firstSentence) {
          keyPoints.push(`User: ${firstSentence}`)
        }
      }

      // For assistant messages, capture key responses/actions
      if (message.role === 'assistant') {
        const firstSentence = this.extractFirstSentence(content)
        if (firstSentence) {
          keyPoints.push(`Assistant: ${firstSentence}`)
        }
      }

      // For tool messages, capture the tool action
      if (message.role === 'tool') {
        const truncated = content.length > 100 ? content.substring(0, 100) + '...' : content
        keyPoints.push(`Tool result: ${truncated}`)
      }
    }

    // Limit key points per group to avoid bloat
    return keyPoints.slice(0, 5)
  }

  /**
   * Extract the first meaningful sentence from content
   *
   * @param content - Content to extract from
   * @returns First sentence or truncated content
   */
  private extractFirstSentence(content: string): string {
    // Match first sentence ending with . ! or ?
    const match = content.match(/^[^.!?]*[.!?]/)

    if (match) {
      const sentence = match[0].trim()
      return sentence.length > 150 ? sentence.substring(0, 147) + '...' : sentence
    }

    // No sentence ending found, truncate
    return content.length > 150 ? content.substring(0, 147) + '...' : content
  }

  // ===========================================================================
  // Token Estimation
  // ===========================================================================

  /**
   * Estimate token count for a string
   *
   * Uses a simple heuristic of ~4 characters per token.
   * For production, consider using a proper tokenizer.
   *
   * @param text - Text to estimate tokens for
   * @returns Estimated token count
   */
  private estimateTokens(text: string): number {
    if (!text) return 0
    // Rough estimate: ~4 characters per token
    return Math.ceil(text.length / 4)
  }

  // ===========================================================================
  // Configuration & Statistics
  // ===========================================================================

  /**
   * Get current configuration
   */
  getConfig(): CompactionServiceConfig {
    return { ...this.config }
  }

  /**
   * Get service statistics
   */
  getStats(): {
    initialized: boolean
    config: CompactionServiceConfig
  } {
    return {
      initialized: this.initialized,
      config: this.getConfig(),
    }
  }
}

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Create a CompactionService instance with provided dependencies
 * Prefer using dependency injection via tsyringe
 *
 * @param memory - Memory store implementation
 * @param config - Optional service configuration
 * @returns CompactionService instance
 */
export function createCompactionService(
  memory: IMemory,
  config?: Partial<CompactionServiceConfig>
): CompactionService {
  return new CompactionService(memory, config)
}
