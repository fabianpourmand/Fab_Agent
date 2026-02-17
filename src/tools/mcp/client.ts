import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { type ITool } from '../../core/interfaces/index.js'
import { createToolLogger } from '../../observability/logger.js'
import { MCPTool } from './mcp-tool.js'

// ============================================================================
// Types
// ============================================================================

export interface MCPServerConfig {
  /** Human-readable server identifier, used as the tool namespace prefix */
  name: string
  /** Executable to spawn for the MCP server */
  command: string
  /** Command-line arguments passed to the executable */
  args?: string[]
  /** Additional environment variables for the spawned process */
  env?: Record<string, string>
}

// ============================================================================
// MCPClient
// ============================================================================

/**
 * Manages connections to one or more MCP servers over stdio transport.
 * Each server's tools are registered as MCPTool instances with a namespaced
 * name (`serverName__toolName`). A failed server connection is logged and
 * skipped rather than aborting the entire connect() call.
 */
export class MCPClient {
  private readonly clients = new Map<string, Client>()
  private readonly tools = new Map<string, MCPTool>()

  private readonly logger = createToolLogger('mcp-client')

  constructor(private readonly servers: MCPServerConfig[]) {}

  /**
   * Connects to all configured MCP servers, discovers their tools, and
   * registers MCPTool wrappers for each discovered tool.
   *
   * Failures for individual servers are logged and skipped; the method
   * only rejects if a critical non-server-specific error occurs.
   */
  async connect(): Promise<void> {
    for (const serverConfig of this.servers) {
      try {
        await this.connectServer(serverConfig)
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error)

        this.logger.error(
          { server: serverConfig.name, error: errorMessage },
          'Failed to connect to MCP server'
        )
      }
    }
  }

  /**
   * Disconnects from all connected MCP servers and clears the tool registry.
   */
  async disconnect(): Promise<void> {
    const disconnectPromises = Array.from(this.clients.entries()).map(
      async ([serverName, client]) => {
        try {
          await client.close()
          this.logger.debug({ server: serverName }, 'Disconnected from MCP server')
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : String(error)

          this.logger.warn(
            { server: serverName, error: errorMessage },
            'Error disconnecting from MCP server'
          )
        }
      }
    )

    await Promise.all(disconnectPromises)

    this.clients.clear()
    this.tools.clear()
  }

  /**
   * Returns all registered MCP tools across all connected servers.
   */
  getTools(): ITool[] {
    return Array.from(this.tools.values())
  }

  /**
   * Returns a specific tool by server name and original tool name.
   *
   * @param serverName - The MCP server identifier
   * @param toolName   - The tool's original name as reported by the server
   */
  getTool(serverName: string, toolName: string): ITool | undefined {
    return this.tools.get(`${serverName}__${toolName}`)
  }

  // --------------------------------------------------------------------------
  // Private helpers
  // --------------------------------------------------------------------------

  private async connectServer(serverConfig: MCPServerConfig): Promise<void> {
    this.logger.debug({ server: serverConfig.name }, 'Connecting to MCP server')

    const transport = new StdioClientTransport({
      command: serverConfig.command,
      args: serverConfig.args,
      env: serverConfig.env,
    })

    const client = new Client(
      { name: 'fab-agent', version: '1.0.0' },
      { capabilities: {} }
    )

    await client.connect(transport)

    this.clients.set(serverConfig.name, client)

    this.logger.info(
      { server: serverConfig.name },
      'Connected to MCP server'
    )

    await this.discoverTools(serverConfig.name, client)
  }

  private async discoverTools(serverName: string, client: Client): Promise<void> {
    const response = await client.listTools()

    for (const toolDef of response.tools) {
      const mcpTool = new MCPTool(serverName, toolDef, client)

      this.tools.set(mcpTool.name, mcpTool)

      this.logger.debug(
        { server: serverName, tool: mcpTool.name },
        'Registered MCP tool'
      )
    }

    this.logger.info(
      { server: serverName, toolCount: response.tools.length },
      'Discovered MCP tools'
    )
  }
}
