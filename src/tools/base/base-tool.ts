import { z } from 'zod'
import {
  type ITool,
  type ExecutionContext,
  type ToolResult,
  type ToolSchema,
  type ValidationResult,
  ApprovalLevel,
  ToolExecutionStatus,
} from '../../core/interfaces/index.js'
import { createToolLogger } from '../../observability/logger.js'

// ============================================================================
// Abstract Base Tool
// ============================================================================

/**
 * Abstract base class providing common implementation for all tools.
 * Subclasses must implement the abstract properties and executeInternal method.
 */
export abstract class BaseTool implements ITool {
  // --------------------------------------------------------------------------
  // Abstract properties - must be implemented by subclasses
  // --------------------------------------------------------------------------

  abstract readonly name: string
  abstract readonly description: string
  abstract readonly schema: ToolSchema
  abstract readonly approvalLevel: ApprovalLevel
  abstract readonly tags: string[]

  // --------------------------------------------------------------------------
  // Optional protected Zod validator
  // --------------------------------------------------------------------------

  /**
   * Optional Zod schema for validating input parameters.
   * When set, execute() will validate params before calling executeInternal().
   */
  protected inputValidator?: z.ZodTypeAny

  // --------------------------------------------------------------------------
  // Public API
  // --------------------------------------------------------------------------

  /**
   * Execute the tool with the given parameters and execution context.
   * Validates input if inputValidator is set, then delegates to executeInternal.
   * Returns a structured ToolResult with status, output, error, and durationMs.
   */
  async execute(
    params: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<ToolResult> {
    const logger = createToolLogger(this.name)
    const startTime = Date.now()

    if (this.inputValidator) {
      const parseResult = this.inputValidator.safeParse(params)
      if (!parseResult.success) {
        const durationMs = Date.now() - startTime
        const errorMessage = parseResult.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ')

        logger.warn({ tool: this.name, error: errorMessage }, 'Tool input validation failed')

        return {
          status: ToolExecutionStatus.FAILURE,
          error: `Validation failed: ${errorMessage}`,
          durationMs,
        }
      }
    }

    try {
      const output = await this.executeInternal(params, context)
      const durationMs = Date.now() - startTime

      logger.debug({ tool: this.name, durationMs }, 'Tool executed successfully')

      return {
        status: ToolExecutionStatus.SUCCESS,
        output,
        durationMs,
      }
    } catch (error) {
      const durationMs = Date.now() - startTime
      const errorMessage =
        error instanceof Error ? error.message : String(error)

      logger.error({ tool: this.name, durationMs, error: errorMessage }, 'Tool execution failed')

      return {
        status: ToolExecutionStatus.FAILURE,
        error: errorMessage,
        durationMs,
      }
    }
  }

  /**
   * Validate tool parameters using the inputValidator if set,
   * otherwise performs basic schema-level validation using ToolSchema.
   */
  validate(params: Record<string, unknown>): ValidationResult {
    if (this.inputValidator) {
      const result = this.inputValidator.safeParse(params)
      if (result.success) {
        return { valid: true }
      }
      return {
        valid: false,
        errors: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
          code: issue.code,
        })),
      }
    }

    // Basic structural validation against the JSON schema
    const requiredFields = this.schema.required ?? []
    const errors: Array<{ path: string; message: string; code?: string }> = []

    for (const field of requiredFields) {
      if (!(field in params) || params[field] === undefined || params[field] === null) {
        errors.push({
          path: field,
          message: `Required field '${field}' is missing`,
          code: 'required',
        })
      }
    }

    if (errors.length > 0) {
      return { valid: false, errors }
    }

    return { valid: true }
  }

  /**
   * Check whether this tool is available in the given execution context.
   * Returns true by default; subclasses can override to add availability logic.
   */
  async isAvailable(_context: ExecutionContext): Promise<boolean> {
    return true
  }

  // --------------------------------------------------------------------------
  // Abstract methods - must be implemented by subclasses
  // --------------------------------------------------------------------------

  /**
   * Core implementation of the tool logic.
   * Called by execute() after successful input validation.
   */
  protected abstract executeInternal(
    params: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<unknown>
}
