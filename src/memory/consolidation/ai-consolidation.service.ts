/**
 * AI Memory Consolidation Service
 *
 * Uses LLM to intelligently consolidate and summarize memories.
 * Unlike basic compaction which uses heuristics, this service:
 *   - Uses LLM to generate intelligent summaries
 *   - Extracts key facts and decisions
 *   - Identifies patterns and insights
 *   - Preserves important context while reducing tokens
 *
 * Inspired by Agent Zero's memory consolidation pattern.
 *
 * @module memory/consolidation/ai-consolidation.service
 */

import { randomUUID } from 'crypto'
import { z } from 'zod'
import { IProvider, CompletionRequest } from '../../core/interfaces/index.js'
import { IMemory } from '../../core/container.js'
import { getRootLogger } from '../../observability/logger.js'

// =============================================================================
// TYPES & SCHEMAS
// =============================================================================

/**
 * Memory entry for consolidation
 */
export const MemoryEntrySchema = z.object({
  id: z.string(),
  content: z.string(),
  type: z.enum(['episodic', 'semantic', 'procedural', 'working']).optional(),
  timestamp: z.date(),
  metadata: z.record(z.string(), z.unknown()).optional()
})

export type MemoryEntry = z.infer<typeof MemoryEntrySchema>

/**
 * Consolidation result
 */
export interface ConsolidationResult {
  id: string
  originalCount: number
  originalTokens: number
  consolidatedContent: string
  consolidatedTokens: number
  tokensSaved: number
  compressionRatio: number
  extractedFacts: string[]
  extractedDecisions: string[]
  extractedInsights: string[]
  executedAt: Date
  durationMs: number
}

/**
 * Consolidation options
 */
export const ConsolidationOptionsSchema = z.object({
  /** Maximum tokens for consolidated output */
  maxOutputTokens: z.number().int().positive().default(2000),
  /** Whether to extract structured facts */
  extractFacts: z.boolean().default(true),
  /** Whether to extract decisions made */
  extractDecisions: z.boolean().default(true),
  /** Whether to extract insights/patterns */
  extractInsights: z.boolean().default(true),
  /** Custom consolidation prompt */
  customPrompt: z.string().optional(),
  /** Minimum memories required for consolidation */
  minMemories: z.number().int().positive().default(5)
})

export type ConsolidationOptions = z.infer<typeof ConsolidationOptionsSchema>

// =============================================================================
// PROMPTS
// =============================================================================

const CONSOLIDATION_SYSTEM_PROMPT = `You are an AI memory consolidation specialist. Your task is to intelligently summarize and consolidate a collection of memories while preserving the most important information.

Guidelines:
1. Preserve key facts, decisions, and insights
2. Maintain temporal relationships where important
3. Identify patterns and recurring themes
4. Remove redundant information
5. Keep actionable items prominent
6. Preserve names, dates, and specific details that matter
7. Group related information together

Your output should be a coherent narrative that captures the essence of all the memories.`

const EXTRACTION_PROMPT = `Based on the memories provided, extract the following structured information:

## Facts
List key factual information (names, dates, quantities, technical details):

## Decisions
List any decisions that were made:

## Insights
List any patterns, learnings, or insights discovered:

## Summary
Provide a consolidated narrative summary that preserves the most important context.`

// =============================================================================
// AI CONSOLIDATION SERVICE
// =============================================================================

export class AIConsolidationService {
  private readonly logger = getRootLogger().child({ component: 'AIConsolidationService' })
  private readonly consolidationHistory: ConsolidationResult[] = []

  constructor(
    private readonly provider: IProvider,
    private readonly memory?: IMemory
  ) {}

  // ===========================================================================
  // Consolidation
  // ===========================================================================

  /**
   * Consolidate a collection of memories using LLM
   */
  async consolidate(
    memories: MemoryEntry[],
    options?: Partial<ConsolidationOptions>
  ): Promise<ConsolidationResult> {
    const opts = ConsolidationOptionsSchema.parse(options ?? {})
    const start = Date.now()

    if (memories.length < opts.minMemories) {
      throw new Error(`At least ${opts.minMemories} memories required for consolidation`)
    }

    this.logger.info({ memoryCount: memories.length }, 'Starting AI consolidation')

    // Calculate original tokens
    const originalContent = memories.map((m) => m.content).join('\n\n')
    const originalTokens = this.estimateTokens(originalContent)

    // Build the consolidation request
    const memoriesText = memories
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
      .map((m, i) => {
        const timestamp = m.timestamp.toISOString()
        const type = m.type ?? 'general'
        return `[Memory ${i + 1}] (${type}, ${timestamp})\n${m.content}`
      })
      .join('\n\n---\n\n')

    const userPrompt = opts.customPrompt
      ? `${opts.customPrompt}\n\nMemories to consolidate:\n\n${memoriesText}`
      : `${EXTRACTION_PROMPT}\n\nMemories to consolidate:\n\n${memoriesText}`

    const request: CompletionRequest = {
      systemPrompt: CONSOLIDATION_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt }],
      maxTokens: opts.maxOutputTokens
    }

    const response = await this.provider.complete(request)

    // Parse the response
    const { facts, decisions, insights, summary } = this.parseConsolidationResponse(
      response.content,
      opts
    )

    const consolidatedTokens = this.estimateTokens(response.content)
    const tokensSaved = Math.max(0, originalTokens - consolidatedTokens)

    const result: ConsolidationResult = {
      id: randomUUID(),
      originalCount: memories.length,
      originalTokens,
      consolidatedContent: summary,
      consolidatedTokens,
      tokensSaved,
      compressionRatio: originalTokens > 0 ? consolidatedTokens / originalTokens : 1,
      extractedFacts: facts,
      extractedDecisions: decisions,
      extractedInsights: insights,
      executedAt: new Date(),
      durationMs: Date.now() - start
    }

    // Store in history
    this.consolidationHistory.push(result)
    if (this.consolidationHistory.length > 50) {
      this.consolidationHistory.shift()
    }

    // Store consolidated memory if memory service available
    if (this.memory) {
      await this.storeConsolidatedMemory(result)
    }

    this.logger.info({
      id: result.id,
      originalTokens,
      consolidatedTokens,
      tokensSaved,
      compressionRatio: Math.round(result.compressionRatio * 100) / 100,
      durationMs: result.durationMs
    }, 'AI consolidation completed')

    return result
  }

  /**
   * Consolidate memories from a specific namespace
   * Note: Requires a compatible memory service with search capabilities
   */
  async consolidateNamespace(
    _namespace: string,
    _options?: Partial<ConsolidationOptions> & { olderThan?: Date }
  ): Promise<ConsolidationResult> {
    // This method requires a more sophisticated memory interface
    // For now, use consolidate() directly with your own memory entries
    throw new Error('consolidateNamespace requires direct memory integration. Use consolidate() with your own entries.')
  }

  /**
   * Consolidate a conversation/session
   */
  async consolidateSession(
    sessionId: string,
    messages: Array<{ role: string; content: string; timestamp?: Date }>,
    options?: Partial<ConsolidationOptions>
  ): Promise<ConsolidationResult> {
    // Convert messages to memory entries
    const memories: MemoryEntry[] = messages.map((m, i) => ({
      id: `${sessionId}-${i}`,
      content: `[${m.role}]: ${m.content}`,
      type: 'episodic' as const,
      timestamp: m.timestamp ?? new Date(Date.now() - (messages.length - i) * 60000)
    }))

    return this.consolidate(memories, options)
  }

  // ===========================================================================
  // Periodic Consolidation
  // ===========================================================================

  /**
   * Run periodic consolidation on old memories
   * Call this from a heartbeat or cron job
   */
  async runPeriodicConsolidation(config: {
    namespaces: string[]
    maxAgeHours: number
    options?: Partial<ConsolidationOptions>
  }): Promise<ConsolidationResult[]> {
    const results: ConsolidationResult[] = []
    const cutoffDate = new Date(Date.now() - config.maxAgeHours * 60 * 60 * 1000)

    for (const namespace of config.namespaces) {
      try {
        const result = await this.consolidateNamespace(namespace, {
          ...config.options,
          olderThan: cutoffDate
        })
        results.push(result)
      } catch (err) {
        this.logger.error({
          namespace,
          error: err instanceof Error ? err.message : String(err)
        }, 'Periodic consolidation failed for namespace')
      }
    }

    return results
  }

  // ===========================================================================
  // Internal Helpers
  // ===========================================================================

  /**
   * Parse the LLM response to extract structured data
   */
  private parseConsolidationResponse(
    content: string,
    options: ConsolidationOptions
  ): {
    facts: string[]
    decisions: string[]
    insights: string[]
    summary: string
  } {
    const facts: string[] = []
    const decisions: string[] = []
    const insights: string[] = []
    let summary = content

    // Try to parse structured sections
    const factsMatch = content.match(/## Facts\n([\s\S]*?)(?=## Decisions|## Insights|## Summary|$)/i)
    const decisionsMatch = content.match(/## Decisions\n([\s\S]*?)(?=## Facts|## Insights|## Summary|$)/i)
    const insightsMatch = content.match(/## Insights\n([\s\S]*?)(?=## Facts|## Decisions|## Summary|$)/i)
    const summaryMatch = content.match(/## Summary\n([\s\S]*?)$/i)

    if (options.extractFacts && factsMatch) {
      const lines = factsMatch[1].trim().split('\n').filter((l) => l.trim().startsWith('-'))
      facts.push(...lines.map((l) => l.replace(/^-\s*/, '').trim()))
    }

    if (options.extractDecisions && decisionsMatch) {
      const lines = decisionsMatch[1].trim().split('\n').filter((l) => l.trim().startsWith('-'))
      decisions.push(...lines.map((l) => l.replace(/^-\s*/, '').trim()))
    }

    if (options.extractInsights && insightsMatch) {
      const lines = insightsMatch[1].trim().split('\n').filter((l) => l.trim().startsWith('-'))
      insights.push(...lines.map((l) => l.replace(/^-\s*/, '').trim()))
    }

    if (summaryMatch) {
      summary = summaryMatch[1].trim()
    }

    return { facts, decisions, insights, summary }
  }

  /**
   * Store consolidated memory
   */
  private async storeConsolidatedMemory(result: ConsolidationResult): Promise<void> {
    if (!this.memory) return

    const consolidatedEntry = {
      type: 'consolidated',
      content: result.consolidatedContent,
      facts: result.extractedFacts,
      decisions: result.extractedDecisions,
      insights: result.extractedInsights,
      originalCount: result.originalCount,
      tokensSaved: result.tokensSaved,
      consolidatedAt: result.executedAt
    }

    await this.memory.set(`consolidated:${result.id}`, consolidatedEntry, {
      namespace: 'consolidated',
      tags: ['ai-consolidation']
    })
  }

  /**
   * Estimate token count
   */
  private estimateTokens(text: string): number {
    if (!text) return 0
    return Math.ceil(text.length / 4)
  }

  // ===========================================================================
  // History & Stats
  // ===========================================================================

  /**
   * Get consolidation history
   */
  getHistory(limit = 10): ConsolidationResult[] {
    return this.consolidationHistory.slice(-limit).reverse()
  }

  /**
   * Get consolidation statistics
   */
  getStats(): {
    totalConsolidations: number
    totalMemoriesProcessed: number
    totalTokensSaved: number
    averageCompressionRatio: number
  } {
    const total = this.consolidationHistory.length
    if (total === 0) {
      return {
        totalConsolidations: 0,
        totalMemoriesProcessed: 0,
        totalTokensSaved: 0,
        averageCompressionRatio: 0
      }
    }

    const totalMemories = this.consolidationHistory.reduce((sum, r) => sum + r.originalCount, 0)
    const totalTokensSaved = this.consolidationHistory.reduce((sum, r) => sum + r.tokensSaved, 0)
    const avgRatio = this.consolidationHistory.reduce((sum, r) => sum + r.compressionRatio, 0) / total

    return {
      totalConsolidations: total,
      totalMemoriesProcessed: totalMemories,
      totalTokensSaved,
      averageCompressionRatio: Math.round(avgRatio * 100) / 100
    }
  }
}

// =============================================================================
// FACTORY
// =============================================================================

export function createAIConsolidationService(
  provider: IProvider,
  memory?: IMemory
): AIConsolidationService {
  return new AIConsolidationService(provider, memory)
}
