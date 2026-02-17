/**
 * Solution Memory Module
 *
 * Re-exports all types, schemas, and services for the solution memory system.
 * Implements the Agent Zero pattern for auto-saving successful task completions.
 */

export {
  // Service
  SolutionMemoryService,
  SOLUTION_MEMORY_TOKEN,
  registerSolutionMemory,

  // Schemas
  SolutionSchema,
  CreateSolutionSchema,
  SolutionFeedbackSchema,
  SolutionMetadataSchema,
  SolutionSearchOptionsSchema,

  // Types
  type Solution,
  type CreateSolution,
  type SolutionFeedback,
  type SolutionMetadata,
  type SolutionSearchOptions
} from './solution.memory.js'
