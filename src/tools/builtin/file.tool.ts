import { promises as fs } from 'fs'
import path from 'path'
import { z } from 'zod'
import { BaseTool } from '../base/base-tool.js'
import {
  ApprovalLevel,
  type ExecutionContext,
  type ToolSchema,
} from '../../core/interfaces/index.js'

// ============================================================================
// Input Schema
// ============================================================================

const FileInputSchema = z.discriminatedUnion('operation', [
  z.object({
    operation: z.literal('read'),
    path: z.string().min(1),
    encoding: z.string().optional().default('utf-8'),
  }),
  z.object({
    operation: z.literal('write'),
    path: z.string().min(1),
    content: z.string(),
  }),
  z.object({
    operation: z.literal('list'),
    path: z.string().min(1),
  }),
  z.object({
    operation: z.literal('exists'),
    path: z.string().min(1),
  }),
  z.object({
    operation: z.literal('delete'),
    path: z.string().min(1),
  }),
  z.object({
    operation: z.literal('mkdir'),
    path: z.string().min(1),
  }),
  z.object({
    operation: z.literal('glob'),
    path: z.string().min(1),
    pattern: z.string().min(1),
  }),
])

type FileInput = z.infer<typeof FileInputSchema>

// ============================================================================
// FileTool
// ============================================================================

/**
 * FileTool provides safe file system operations sandboxed to a workspace root.
 * All paths are resolved and validated to prevent directory traversal attacks.
 */
export class FileTool extends BaseTool {
  readonly name = 'file'
  readonly description = 'Read, write, and manage files within the workspace sandbox'
  readonly approvalLevel = ApprovalLevel.HIGH
  readonly tags = ['builtin', 'filesystem', 'file']

  readonly schema: ToolSchema = {
    type: 'object',
    properties: {
      operation: {
        type: 'string',
        description: 'File operation to perform',
        enum: ['read', 'write', 'list', 'exists', 'delete', 'mkdir', 'glob'],
      },
      path: {
        type: 'string',
        description: 'Relative path within the workspace sandbox',
      },
      content: {
        type: 'string',
        description: 'File content for write operations',
      },
      pattern: {
        type: 'string',
        description: 'Glob pattern for glob operations',
      },
      encoding: {
        type: 'string',
        description: 'File encoding for read operations (default: utf-8)',
      },
    },
    required: ['operation', 'path'],
    additionalProperties: false,
  }

  private readonly workspaceRoot: string

  constructor(workspaceRoot: string = process.cwd()) {
    super()
    this.workspaceRoot = path.resolve(workspaceRoot)
    this.inputValidator = FileInputSchema
  }

  // --------------------------------------------------------------------------
  // Security: path traversal guard
  // --------------------------------------------------------------------------

  /**
   * Resolves the given inputPath relative to workspaceRoot and validates that
   * the resolved path remains inside the workspace sandbox.
   */
  private resolveSafePath(inputPath: string): string {
    const resolved = path.resolve(this.workspaceRoot, inputPath)
    if (!resolved.startsWith(this.workspaceRoot)) {
      throw new Error('Path traversal detected')
    }
    return resolved
  }

  // --------------------------------------------------------------------------
  // Core implementation
  // --------------------------------------------------------------------------

  protected async executeInternal(
    params: Record<string, unknown>,
    _context: ExecutionContext
  ): Promise<unknown> {
    const input = params as FileInput

    switch (input.operation) {
      case 'read':
        return this.handleRead(input.path, input.encoding ?? 'utf-8')

      case 'write':
        return this.handleWrite(input.path, input.content)

      case 'list':
        return this.handleList(input.path)

      case 'exists':
        return this.handleExists(input.path)

      case 'delete':
        return this.handleDelete(input.path)

      case 'mkdir':
        return this.handleMkdir(input.path)

      case 'glob':
        return this.handleGlob(input.path, input.pattern)
    }
  }

  // --------------------------------------------------------------------------
  // Operation handlers
  // --------------------------------------------------------------------------

  private async handleRead(
    inputPath: string,
    encoding: string
  ): Promise<{ content: string; size: number }> {
    const safePath = this.resolveSafePath(inputPath)
    const content = await fs.readFile(safePath, encoding as BufferEncoding)
    const stats = await fs.stat(safePath)
    return { content, size: stats.size }
  }

  private async handleWrite(
    inputPath: string,
    content: string
  ): Promise<{ path: string; written: number }> {
    const safePath = this.resolveSafePath(inputPath)
    const dir = path.dirname(safePath)
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(safePath, content)
    return {
      path: path.relative(this.workspaceRoot, safePath),
      written: content.length,
    }
  }

  private async handleList(
    inputPath: string
  ): Promise<{ entries: Array<{ name: string; type: 'file' | 'dir'; size?: number }> }> {
    const safePath = this.resolveSafePath(inputPath)
    const dirents = await fs.readdir(safePath, { withFileTypes: true })

    const entries = await Promise.all(
      dirents.map(async (dirent) => {
        if (dirent.isDirectory()) {
          return { name: dirent.name, type: 'dir' as const }
        }
        const filePath = path.join(safePath, dirent.name)
        const stats = await fs.stat(filePath)
        return { name: dirent.name, type: 'file' as const, size: stats.size }
      })
    )

    return { entries }
  }

  private async handleExists(inputPath: string): Promise<{ exists: boolean }> {
    const safePath = this.resolveSafePath(inputPath)
    try {
      await fs.stat(safePath)
      return { exists: true }
    } catch {
      return { exists: false }
    }
  }

  private async handleDelete(inputPath: string): Promise<{ deleted: boolean }> {
    const safePath = this.resolveSafePath(inputPath)
    const stats = await fs.stat(safePath)
    if (stats.isDirectory()) {
      await fs.rm(safePath, { recursive: true })
    } else {
      await fs.unlink(safePath)
    }
    return { deleted: true }
  }

  private async handleMkdir(inputPath: string): Promise<{ created: boolean }> {
    const safePath = this.resolveSafePath(inputPath)
    await fs.mkdir(safePath, { recursive: true })
    return { created: true }
  }

  private async handleGlob(
    inputPath: string,
    pattern: string
  ): Promise<{ matches: string[] }> {
    // Resolve the search root (inputPath is used as the search base)
    const safeBase = this.resolveSafePath(inputPath)
    const matches = await this.collectGlobMatches(safeBase, pattern)
    const relativeMatches = matches.map((m) => path.relative(this.workspaceRoot, m))
    return { matches: relativeMatches }
  }

  /**
   * Recursively lists all files under `dir` and returns those whose
   * relative-to-dir path matches `pattern` using a simple glob-style filter.
   */
  private async collectGlobMatches(
    dir: string,
    pattern: string
  ): Promise<string[]> {
    const results: string[] = []
    await this.walkDir(dir, dir, pattern, results)
    return results
  }

  private async walkDir(
    baseDir: string,
    currentDir: string,
    pattern: string,
    results: string[]
  ): Promise<void> {
    let dirents: import('fs').Dirent[]

    try {
      dirents = await fs.readdir(currentDir, { withFileTypes: true })
    } catch {
      return
    }

    for (const dirent of dirents) {
      const fullPath = path.join(currentDir, dirent.name)
      if (dirent.isDirectory()) {
        await this.walkDir(baseDir, fullPath, pattern, results)
      } else {
        const relativePath = path.relative(baseDir, fullPath)
        if (this.matchGlobPattern(relativePath, pattern)) {
          results.push(fullPath)
        }
      }
    }
  }

  /**
   * Converts a simple glob pattern to a RegExp and tests the path.
   * Supports `*` (any non-separator chars) and `**` (any chars including separators).
   */
  private matchGlobPattern(filePath: string, pattern: string): boolean {
    const normalizedPath = filePath.split(path.sep).join('/')
    const normalizedPattern = pattern.split(path.sep).join('/')

    const regexStr = normalizedPattern
      .split('**')
      .map((part) =>
        part
          .split('*')
          .map((s) => s.replace(/[.+^${}()|[\]\\]/g, '\\$&'))
          .join('[^/]*')
      )
      .join('.*')

    const regex = new RegExp(`^${regexStr}$`)
    return regex.test(normalizedPath)
  }
}
