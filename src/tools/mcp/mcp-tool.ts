import { type Client } from '@modelcontextprotocol/sdk/client/index.js'
import { BaseTool } from '../base/base-tool.js'
import {
  type ExecutionContext,
  type ToolSchema,
  ApprovalLevel,
} from '../../core/interfaces/index.js'
import { createToolLogger } from '../../observability/logger.js'

// ============================================================================
// Tool Definition Type
// ============================================================================

export interface MCPToolDefinition {
  name: string
  description?: string
  inputSchema: {
    type: 'object'
    properties?: Record<string, object>
    required?: string[]
    [key: string]: unknown
  }
}

// ============================================================================
// MCPTool
// ============================================================================

/**
 * Wraps an MCP server tool as an ITool, bridging the MCP protocol to the
 * agent's tool system. The tool name is namespaced as `serverName__toolName`
 * to avoid collisions between tools from different MCP servers.
 */
export class MCPTool extends BaseTool {
  readonly name: string
  readonly description: string
  readonly schema: ToolSchema
  readonly approvalLevel = ApprovalLevel.MEDIUM
  readonly tags: string[]

  /** The original tool name as declared by the MCP server (without namespace prefix) */
  private readonly originalToolName: string

  private readonly client: Client

  constructor(
    serverName: string,
    toolDef: MCPToolDefinition,
    client: Client
  ) {
    super()

    this.originalToolName = toolDef.name
    this.name = `${serverName}__${toolDef.name}`
    this.description = toolDef.description ?? ''
    this.client = client
    this.tags = ['mcp', serverName]

    // Build a ToolSchema from the MCP inputSchema.
    // MCP inputSchema.properties uses Record<string, object>, but ToolSchema
    // requires more specific property descriptors. We cast here since MCP servers
    // may not provide full type information, and the schema is used primarily for
    // documentation and basic validation purposes.
    this.schema = {
      type: 'object',
      properties: (toolDef.inputSchema.properties ?? {}) as ToolSchema['properties'],
      required: toolDef.inputSchema.required,
      additionalProperties: true,
    }
  }

  protected async executeInternal(
    params: Record<string, unknown>,
    _context: ExecutionContext
  ): Promise<unknown> {
    const logger = createToolLogger(this.name)

    logger.debug(
      { tool: this.name, originalName: this.originalToolName },
      'Calling MCP tool'
    )

    try {
      const result = await this.client.callTool({
        name: this.originalToolName,
        arguments: params,
      })

      // The callTool result is a union type; narrow to the standard content form
      // which has `content` array and optional `isError` flag.
      const standardResult = result as {
        content: Array<{ type: string; text?: string; [key: string]: unknown }>
        isError?: boolean
        [key: string]: unknown
      }

      // Check if the MCP tool returned an error response
      if (standardResult.isError === true) {
        const errorContent = standardResult.content
          .filter((c) => c.type === 'text')
          .map((c) => c.text ?? '')
          .join('\n')

        throw new Error(`MCP tool error: ${errorContent}`)
      }

      return standardResult.content
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error)

      logger.error(
        { tool: this.name, originalName: this.originalToolName, error: errorMessage },
        'MCP tool call failed'
      )

      throw new Error(`MCP tool '${this.name}' failed: ${errorMessage}`)
    }
  }
}
