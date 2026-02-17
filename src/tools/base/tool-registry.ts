import {
  type ITool,
  type IToolRegistry,
  type ExecutionContext,
  ApprovalLevel,
} from '../../core/interfaces/index.js'
import { getRootLogger } from '../../observability/logger.js'

// ============================================================================
// Tool Registry
// ============================================================================

/**
 * Registry for managing ITool instances.
 * Supports registration, lookup, filtering, and LLM tool-definition generation.
 */
export class ToolRegistry implements IToolRegistry {
  private readonly tools = new Map<string, ITool>()

  // --------------------------------------------------------------------------
  // Registration
  // --------------------------------------------------------------------------

  /**
   * Register a tool. Throws if a tool with the same name is already registered.
   */
  register(tool: ITool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(
        `Tool '${tool.name}' is already registered. Unregister it first or use a unique name.`
      )
    }
    this.tools.set(tool.name, tool)
    getRootLogger().debug({ tool: tool.name }, 'Tool registered')
  }

  /**
   * Unregister a tool by name.
   * Returns true if the tool was found and removed, false otherwise.
   */
  unregister(name: string): boolean {
    const removed = this.tools.delete(name)
    if (removed) {
      getRootLogger().debug({ tool: name }, 'Tool unregistered')
    }
    return removed
  }

  // --------------------------------------------------------------------------
  // Retrieval
  // --------------------------------------------------------------------------

  /**
   * Get a tool by name. Returns undefined if not found.
   */
  get(name: string): ITool | undefined {
    return this.tools.get(name)
  }

  /**
   * List all registered tools, optionally filtered by tags and/or approvalLevel.
   * When tags are provided, only tools that contain at least one matching tag are returned.
   * When approvalLevel is provided, only tools with that exact approval level are returned.
   */
  list(filters?: { tags?: string[]; approvalLevel?: ApprovalLevel }): ITool[] {
    let result = Array.from(this.tools.values())

    if (filters?.tags && filters.tags.length > 0) {
      const filterTags = new Set(filters.tags)
      result = result.filter((tool) =>
        tool.tags.some((tag) => filterTags.has(tag))
      )
    }

    if (filters?.approvalLevel !== undefined) {
      result = result.filter(
        (tool) => tool.approvalLevel === filters.approvalLevel
      )
    }

    return result
  }

  /**
   * Get all tools that are available in the given execution context.
   * Calls tool.isAvailable(context) when implemented; defaults to true otherwise.
   */
  async getAvailable(context: ExecutionContext): Promise<ITool[]> {
    const allTools = Array.from(this.tools.values())

    const availabilityChecks = await Promise.all(
      allTools.map(async (tool) => {
        if (typeof tool.isAvailable === 'function') {
          try {
            const available = await tool.isAvailable(context)
            return { tool, available }
          } catch {
            return { tool, available: false }
          }
        }
        return { tool, available: true }
      })
    )

    return availabilityChecks
      .filter(({ available }) => available)
      .map(({ tool }) => tool)
  }

  /**
   * Get tool definitions suitable for LLM function-calling APIs.
   * If toolNames is provided, only those tools are returned.
   * Returns an array of { name, description, inputSchema }.
   */
  getToolDefinitions(
    toolNames?: string[]
  ): Array<{ name: string; description: string; inputSchema: Record<string, unknown> }> {
    let tools: ITool[]

    if (toolNames && toolNames.length > 0) {
      tools = toolNames
        .map((name) => this.tools.get(name))
        .filter((tool): tool is ITool => tool !== undefined)
    } else {
      tools = Array.from(this.tools.values())
    }

    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.schema as unknown as Record<string, unknown>,
    }))
  }
}

// ============================================================================
// Singleton management
// ============================================================================

let _registryInstance: ToolRegistry | undefined

/**
 * Get the singleton ToolRegistry instance, creating it on first call.
 */
export function getToolRegistry(): ToolRegistry {
  if (!_registryInstance) {
    _registryInstance = new ToolRegistry()
  }
  return _registryInstance
}

/**
 * Reset the singleton ToolRegistry instance.
 * Primarily intended for use in tests to ensure a clean state.
 */
export function resetToolRegistry(): void {
  _registryInstance = undefined
}
