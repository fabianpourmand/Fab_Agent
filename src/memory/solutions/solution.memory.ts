/**
 * Solution Memory Service for Fab Agent
 *
 * Implements the Agent Zero pattern for auto-saving successful task completions.
 * Uses SQLite memory store for persistence and embeddings for semantic similarity search.
 *
 * This service enables the agent to learn from past solutions and apply similar
 * approaches to new problems, improving efficiency over time.
 */

import 'reflect-metadata'
import { singleton, injectable, inject } from 'tsyringe'
import { z } from 'zod'
import { randomBytes } from 'crypto'

import { MEMORY_TOKEN, type IMemory, type MemoryQuery } from '../../core/container.js'
import { MemoryError, ErrorCode, ValidationError } from '../../core/errors/index.js'
import { getLoggerFactory, type Logger } from '../../observability/logger.js'
import type { ZodIssue } from 'zod'

// =============================================================================
// Constants
// =============================================================================

const SOLUTION_NAMESPACE = 'solutions'
const DEFAULT_SIMILARITY_LIMIT = 10
const SOLUTION_ID_PREFIX = 'sol_'
const SOLUTION_ID_LENGTH = 16

// =============================================================================
// Zod Schemas
// =============================================================================

/**
 * Schema for solution feedback
 */
export const SolutionFeedbackSchema = z.object({
  helpful: z.boolean(),
  notes: z.string().optional()
})

export type SolutionFeedback = z.infer<typeof SolutionFeedbackSchema>

/**
 * Schema for solution metadata
 */
export const SolutionMetadataSchema = z.object({
  createdAt: z.number(),
  updatedAt: z.number(),
  workspaceId: z.string().optional(),
  userId: z.string().optional(),
  tags: z.array(z.string()).optional()
})

export type SolutionMetadata = z.infer<typeof SolutionMetadataSchema>

/**
 * Schema for a complete solution
 */
export const SolutionSchema = z.object({
  id: z.string(),
  problem: z.string().min(1, 'Problem description cannot be empty'),
  solution: z.string().min(1, 'Solution cannot be empty'),
  steps: z.array(z.string()),
  tools: z.array(z.string()),
  success: z.boolean(),
  feedback: SolutionFeedbackSchema.optional(),
  metadata: SolutionMetadataSchema
})

export type Solution = z.infer<typeof SolutionSchema>

/**
 * Schema for creating a new solution (without id)
 */
export const CreateSolutionSchema = SolutionSchema.omit({ id: true, metadata: true }).extend({
  metadata: z.object({
    workspaceId: z.string().optional(),
    userId: z.string().optional(),
    tags: z.array(z.string()).optional()
  }).optional()
})

export type CreateSolution = z.infer<typeof CreateSolutionSchema>

/**
 * Schema for solution search options
 */
export const SolutionSearchOptionsSchema = z.object({
  limit: z.number().int().positive().max(100).optional(),
  threshold: z.number().min(0).max(1).optional(),
  workspaceId: z.string().optional(),
  userId: z.string().optional(),
  tags: z.array(z.string()).optional(),
  successOnly: z.boolean().optional()
})

export type SolutionSearchOptions = z.infer<typeof SolutionSearchOptionsSchema>

// =============================================================================
// Utility Functions
// =============================================================================

/**
 * Generate a unique solution ID
 */
function generateSolutionId(): string {
  const bytes = randomBytes(SOLUTION_ID_LENGTH)
  return `${SOLUTION_ID_PREFIX}${bytes.toString('hex')}`
}

/**
 * Get current timestamp in milliseconds
 */
function getCurrentTimestamp(): number {
  return Date.now()
}

/**
 * Serialize a solution for storage
 */
function serializeSolution(solution: Solution): string {
  return JSON.stringify(solution)
}

/**
 * Deserialize a solution from storage
 */
function deserializeSolution(data: string): Solution {
  const parsed = JSON.parse(data)
  return SolutionSchema.parse(parsed)
}

/**
 * Generate searchable content from a solution
 * This is used for semantic search indexing
 */
function generateSearchableContent(problem: string, solution: string, steps: string[], tools: string[]): string {
  const parts = [
    `Problem: ${problem}`,
    `Solution: ${solution}`,
    steps.length > 0 ? `Steps: ${steps.join('; ')}` : '',
    tools.length > 0 ? `Tools used: ${tools.join(', ')}` : ''
  ].filter(Boolean)

  return parts.join('\n')
}

// =============================================================================
// Solution Memory Service
// =============================================================================

/**
 * Service for managing solution memory (Agent Zero pattern)
 *
 * Enables the agent to:
 * - Auto-save successful task completions
 * - Find similar past solutions using semantic search
 * - Learn from feedback to improve solution quality
 * - Support workspace isolation for multi-tenant scenarios
 */
@singleton()
@injectable()
export class SolutionMemoryService {
  private readonly logger: Logger
  private initialized = false

  constructor(
    @inject(MEMORY_TOKEN) private readonly memory: IMemory
  ) {
    this.logger = getLoggerFactory().createChild({
      component: 'solution-memory'
    })
  }

  /**
   * Initialize the solution memory service
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('SolutionMemoryService already initialized')
      return
    }

    try {
      // Verify memory service is available
      if (!this.memory) {
        throw new MemoryError('Memory service not available', {
          code: ErrorCode.MEMORY_ERROR
        })
      }

      this.initialized = true
      this.logger.info('SolutionMemoryService initialized successfully')
    } catch (error) {
      this.logger.error({
        err: error instanceof Error ? error : new Error(String(error))
      }, 'Failed to initialize SolutionMemoryService')
      throw error
    }
  }

  /**
   * Check if the service is initialized
   */
  isInitialized(): boolean {
    return this.initialized
  }

  /**
   * Save a successful solution to memory
   *
   * @param solution - The solution to save (without id)
   * @returns The generated solution ID
   */
  async saveSolution(solution: CreateSolution): Promise<string> {
    this.ensureInitialized()

    try {
      // Validate input
      const validated = CreateSolutionSchema.parse(solution)

      // Generate ID and timestamps
      const id = generateSolutionId()
      const now = getCurrentTimestamp()

      // Create full solution object
      const fullSolution: Solution = {
        id,
        problem: validated.problem,
        solution: validated.solution,
        steps: validated.steps,
        tools: validated.tools,
        success: validated.success,
        feedback: validated.feedback,
        metadata: {
          createdAt: now,
          updatedAt: now,
          workspaceId: validated.metadata?.workspaceId,
          userId: validated.metadata?.userId,
          tags: validated.metadata?.tags
        }
      }

      // Validate the full solution
      SolutionSchema.parse(fullSolution)

      // Generate searchable content for indexing
      const searchableContent = generateSearchableContent(
        fullSolution.problem,
        fullSolution.solution,
        fullSolution.steps,
        fullSolution.tools
      )

      // Store in memory with the searchable content as key
      const storageKey = this.buildStorageKey(id)
      const serialized = serializeSolution(fullSolution)

      await this.memory.set(storageKey, {
        solution: serialized,
        searchableContent,
        problem: fullSolution.problem,
        success: fullSolution.success,
        workspaceId: fullSolution.metadata.workspaceId,
        userId: fullSolution.metadata.userId,
        tags: fullSolution.metadata.tags
      }, {
        namespace: SOLUTION_NAMESPACE,
        tags: [
          'solution',
          ...(fullSolution.metadata.tags || []),
          fullSolution.success ? 'successful' : 'failed'
        ]
      })

      this.logger.info({
        solutionId: id,
        problem: fullSolution.problem.substring(0, 100),
        success: fullSolution.success,
        toolsUsed: fullSolution.tools
      }, 'Solution saved successfully')

      return id
    } catch (error) {
      if (error instanceof z.ZodError) {
        const zodError = error as z.ZodError<unknown>
        throw new ValidationError('Invalid solution data', {
          code: ErrorCode.VALIDATION_SCHEMA_FAILED,
          issues: zodError.issues.map((issue: ZodIssue) => ({
            field: issue.path.join('.'),
            message: issue.message,
            code: issue.code
          }))
        })
      }

      this.logger.error({
        err: error instanceof Error ? error : new Error(String(error))
      }, 'Failed to save solution')

      throw new MemoryError('Failed to save solution', {
        code: ErrorCode.MEMORY_STORE_FAILED,
        cause: error instanceof Error ? error : undefined
      })
    }
  }

  /**
   * Find similar solutions using semantic search
   *
   * @param problem - The problem description to search for
   * @param options - Search options including limit and filters
   * @returns Array of similar solutions sorted by relevance
   */
  async findSimilarSolutions(
    problem: string,
    options?: SolutionSearchOptions
  ): Promise<Solution[]> {
    this.ensureInitialized()

    try {
      // Validate input
      if (!problem || problem.trim().length === 0) {
        throw new ValidationError('Problem description cannot be empty', {
          code: ErrorCode.VALIDATION_REQUIRED_FIELD,
          issues: [{
            field: 'problem',
            message: 'Problem description is required',
            code: 'required'
          }]
        })
      }

      const validatedOptions = SolutionSearchOptionsSchema.parse(options || {})
      const limit = validatedOptions.limit ?? DEFAULT_SIMILARITY_LIMIT

      // Build search query
      const query: MemoryQuery = {
        text: problem,
        namespace: SOLUTION_NAMESPACE,
        limit,
        tags: validatedOptions.tags
      }

      // Execute search
      const results = await this.memory.search(query)

      // Filter and transform results
      const solutions: Solution[] = []

      for (const result of results) {
        try {
          const data = result.value as {
            solution: string
            workspaceId?: string
            userId?: string
            success?: boolean
          }

          // Apply workspace/user filters
          if (validatedOptions.workspaceId && data.workspaceId !== validatedOptions.workspaceId) {
            continue
          }

          if (validatedOptions.userId && data.userId !== validatedOptions.userId) {
            continue
          }

          // Deserialize and validate solution
          const solution = deserializeSolution(data.solution)

          // Apply success filter
          if (validatedOptions.successOnly && !solution.success) {
            continue
          }

          solutions.push(solution)
        } catch (parseError) {
          this.logger.warn({
            key: result.key,
            err: parseError instanceof Error ? parseError : new Error(String(parseError))
          }, 'Failed to parse solution, skipping')
        }
      }

      this.logger.debug({
        problem: problem.substring(0, 100),
        resultsFound: solutions.length,
        limit
      }, 'Similar solutions search completed')

      return solutions
    } catch (error) {
      if (error instanceof ValidationError || error instanceof MemoryError) {
        throw error
      }

      this.logger.error({
        err: error instanceof Error ? error : new Error(String(error))
      }, 'Failed to find similar solutions')

      throw new MemoryError('Failed to search solutions', {
        code: ErrorCode.MEMORY_RETRIEVE_FAILED,
        cause: error instanceof Error ? error : undefined
      })
    }
  }

  /**
   * Get a specific solution by ID
   *
   * @param id - The solution ID
   * @returns The solution or null if not found
   */
  async getSolution(id: string): Promise<Solution | null> {
    this.ensureInitialized()

    try {
      if (!id || !id.startsWith(SOLUTION_ID_PREFIX)) {
        return null
      }

      const storageKey = this.buildStorageKey(id)
      const data = await this.memory.get<{
        solution: string
      }>(storageKey)

      if (!data) {
        this.logger.debug({ solutionId: id }, 'Solution not found')
        return null
      }

      const solution = deserializeSolution(data.solution)

      this.logger.debug({ solutionId: id }, 'Solution retrieved successfully')
      return solution
    } catch (error) {
      this.logger.error({
        solutionId: id,
        err: error instanceof Error ? error : new Error(String(error))
      }, 'Failed to get solution')

      throw new MemoryError('Failed to retrieve solution', {
        code: ErrorCode.MEMORY_RETRIEVE_FAILED,
        key: id,
        cause: error instanceof Error ? error : undefined
      })
    }
  }

  /**
   * Delete a solution by ID
   *
   * @param id - The solution ID to delete
   * @returns True if deleted, false if not found
   */
  async deleteSolution(id: string): Promise<boolean> {
    this.ensureInitialized()

    try {
      if (!id || !id.startsWith(SOLUTION_ID_PREFIX)) {
        return false
      }

      const storageKey = this.buildStorageKey(id)
      const exists = await this.memory.exists(storageKey)

      if (!exists) {
        this.logger.debug({ solutionId: id }, 'Solution not found for deletion')
        return false
      }

      const deleted = await this.memory.delete(storageKey)

      if (deleted) {
        this.logger.info({ solutionId: id }, 'Solution deleted successfully')
      }

      return deleted
    } catch (error) {
      this.logger.error({
        solutionId: id,
        err: error instanceof Error ? error : new Error(String(error))
      }, 'Failed to delete solution')

      throw new MemoryError('Failed to delete solution', {
        code: ErrorCode.MEMORY_ERROR,
        key: id,
        cause: error instanceof Error ? error : undefined
      })
    }
  }

  /**
   * Update feedback for a solution
   *
   * @param id - The solution ID
   * @param feedback - The feedback to add/update
   */
  async updateSolutionFeedback(id: string, feedback: SolutionFeedback): Promise<void> {
    this.ensureInitialized()

    try {
      // Validate feedback
      const validatedFeedback = SolutionFeedbackSchema.parse(feedback)

      // Get existing solution
      const solution = await this.getSolution(id)

      if (!solution) {
        throw new MemoryError(`Solution '${id}' not found`, {
          code: ErrorCode.MEMORY_NOT_FOUND,
          key: id
        })
      }

      // Update solution with feedback
      const updatedSolution: Solution = {
        ...solution,
        feedback: validatedFeedback,
        metadata: {
          ...solution.metadata,
          updatedAt: getCurrentTimestamp()
        }
      }

      // Store updated solution
      const storageKey = this.buildStorageKey(id)
      const serialized = serializeSolution(updatedSolution)
      const searchableContent = generateSearchableContent(
        updatedSolution.problem,
        updatedSolution.solution,
        updatedSolution.steps,
        updatedSolution.tools
      )

      await this.memory.set(storageKey, {
        solution: serialized,
        searchableContent,
        problem: updatedSolution.problem,
        success: updatedSolution.success,
        workspaceId: updatedSolution.metadata.workspaceId,
        userId: updatedSolution.metadata.userId,
        tags: updatedSolution.metadata.tags
      }, {
        namespace: SOLUTION_NAMESPACE,
        tags: [
          'solution',
          ...(updatedSolution.metadata.tags || []),
          updatedSolution.success ? 'successful' : 'failed',
          validatedFeedback.helpful ? 'helpful' : 'not-helpful'
        ]
      })

      this.logger.info({
        solutionId: id,
        helpful: validatedFeedback.helpful
      }, 'Solution feedback updated')
    } catch (error) {
      if (error instanceof z.ZodError) {
        const zodError = error as z.ZodError<unknown>
        throw new ValidationError('Invalid feedback data', {
          code: ErrorCode.VALIDATION_SCHEMA_FAILED,
          issues: zodError.issues.map((issue: ZodIssue) => ({
            field: issue.path.join('.'),
            message: issue.message,
            code: issue.code
          }))
        })
      }

      if (error instanceof MemoryError) {
        throw error
      }

      this.logger.error({
        solutionId: id,
        err: error instanceof Error ? error : new Error(String(error))
      }, 'Failed to update solution feedback')

      throw new MemoryError('Failed to update solution feedback', {
        code: ErrorCode.MEMORY_STORE_FAILED,
        key: id,
        cause: error instanceof Error ? error : undefined
      })
    }
  }

  /**
   * Get solutions by workspace ID
   *
   * @param workspaceId - The workspace ID
   * @param limit - Maximum number of solutions to return
   * @returns Array of solutions for the workspace
   */
  async getSolutionsByWorkspace(workspaceId: string, limit = 50): Promise<Solution[]> {
    this.ensureInitialized()

    return this.findSimilarSolutions('', {
      workspaceId,
      limit
    })
  }

  /**
   * Get successful solutions for a user
   *
   * @param userId - The user ID
   * @param limit - Maximum number of solutions to return
   * @returns Array of successful solutions for the user
   */
  async getSuccessfulSolutionsByUser(userId: string, limit = 50): Promise<Solution[]> {
    this.ensureInitialized()

    return this.findSimilarSolutions('', {
      userId,
      successOnly: true,
      limit
    })
  }

  /**
   * Get solutions by tags
   *
   * @param tags - Tags to filter by
   * @param limit - Maximum number of solutions to return
   * @returns Array of solutions matching the tags
   */
  async getSolutionsByTags(tags: string[], limit = 50): Promise<Solution[]> {
    this.ensureInitialized()

    return this.findSimilarSolutions('', {
      tags,
      limit
    })
  }

  /**
   * Build a storage key for a solution
   */
  private buildStorageKey(id: string): string {
    return `${SOLUTION_NAMESPACE}:${id}`
  }

  /**
   * Ensure the service is initialized before operations
   */
  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new MemoryError('SolutionMemoryService is not initialized', {
        code: ErrorCode.MEMORY_ERROR
      })
    }
  }
}

// =============================================================================
// DI Registration
// =============================================================================

export const SOLUTION_MEMORY_TOKEN = Symbol('SolutionMemory')

/**
 * Register SolutionMemoryService with the DI container
 */
export function registerSolutionMemory(): void {
  // Import container dynamically to avoid circular dependencies
  import('tsyringe').then(({ container }) => {
    container.registerSingleton<SolutionMemoryService>(
      SOLUTION_MEMORY_TOKEN,
      SolutionMemoryService
    )
  })
}
