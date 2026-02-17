import { spawn } from 'child_process'
import { z } from 'zod'
import { BaseTool } from '../base/base-tool.js'
import type { BlocklistService } from '../../security/blocklist/blocklist.service.js'
import {
  ApprovalLevel,
  type ExecutionContext,
  type ToolSchema,
} from '../../core/interfaces/index.js'

// =============================================================================
// INPUT SCHEMA
// =============================================================================

const ShellInputSchema = z.object({
  command: z.string().min(1, 'command must be a non-empty string'),
  cwd: z.string().optional(),
  timeout: z.number().int().positive().max(300000).default(30000),
  env: z.record(z.string(), z.string()).optional(),
})

type ShellInput = z.infer<typeof ShellInputSchema>

// =============================================================================
// OUTPUT TYPE
// =============================================================================

interface ShellOutput {
  stdout: string
  stderr: string
  exitCode: number | null
}

// =============================================================================
// SHELL TOOL
// =============================================================================

/**
 * ShellTool - Execute shell commands in a controlled environment.
 *
 * Requires HIGH approval level. Optionally integrates with BlocklistService
 * to prevent execution of known-dangerous command patterns.
 */
export class ShellTool extends BaseTool {
  readonly name = 'shell'
  readonly description = 'Execute shell commands in a controlled environment'
  readonly approvalLevel = ApprovalLevel.HIGH
  readonly tags = ['builtin', 'system', 'shell']

  readonly schema: ToolSchema = {
    type: 'object',
    properties: {
      command: {
        type: 'string',
        description: 'The shell command to execute',
      },
      cwd: {
        type: 'string',
        description: 'Working directory for the command (optional)',
      },
      timeout: {
        type: 'number',
        description: 'Timeout in milliseconds (default: 30000, max: 300000)',
        default: 30000,
      },
      env: {
        type: 'object',
        description: 'Additional environment variables to set (optional)',
      },
    },
    required: ['command'],
    additionalProperties: false,
  }

  private readonly blocklistService?: BlocklistService

  constructor(blocklistService?: BlocklistService) {
    super()
    this.blocklistService = blocklistService
    this.inputValidator = ShellInputSchema
  }

  protected async executeInternal(
    params: Record<string, unknown>,
    _context: ExecutionContext
  ): Promise<ShellOutput> {
    const input: ShellInput = ShellInputSchema.parse(params)
    const { command, cwd, timeout, env } = input

    if (this.blocklistService) {
      const blockResult = await this.blocklistService.isCommandBlocked(command)
      if (blockResult.blocked) {
        throw new Error(
          `Command blocked: ${blockResult.reason ?? 'matches a blocked pattern'}` +
            (blockResult.safeAlternative
              ? `. Safe alternative: ${blockResult.safeAlternative}`
              : '')
        )
      }
    }

    return new Promise<ShellOutput>((resolve, reject) => {
      let stdout = ''
      let stderr = ''

      const child = spawn('sh', ['-c', command], {
        cwd,
        env: { ...process.env, ...env },
        timeout,
      })

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString()
      })

      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString()
      })

      child.on('close', (exitCode: number | null) => {
        resolve({ stdout, stderr, exitCode })
      })

      child.on('error', (err: Error) => {
        reject(new Error(`Failed to execute command: ${err.message}`))
      })
    })
  }
}
