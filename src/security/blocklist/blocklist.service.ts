/**
 * Command Blocklist Service
 *
 * Blocks dangerous commands that could harm the system, exfiltrate data,
 * or perform malicious operations. Provides pattern matching, categorization,
 * and safe alternatives for blocked commands.
 */

import 'reflect-metadata'
import { singleton, injectable } from 'tsyringe'
import { z } from 'zod'
import { createSecurityLogger } from '../../observability/logger.js'
import type { Logger } from 'pino'

// =============================================================================
// TYPES AND SCHEMAS
// =============================================================================

/**
 * Categories of dangerous commands
 */
export enum BlocklistCategory {
  DESTRUCTIVE = 'DESTRUCTIVE',
  SYSTEM_MOD = 'SYSTEM_MOD',
  NETWORK = 'NETWORK',
  INJECTION = 'INJECTION',
  PATH_TRAVERSAL = 'PATH_TRAVERSAL',
}

export const BlocklistCategorySchema = z.nativeEnum(BlocklistCategory)

/**
 * A blocked pattern entry
 */
export interface BlockedPattern {
  id: string
  pattern: RegExp
  reason: string
  category: BlocklistCategory
  severity: 'low' | 'medium' | 'high' | 'critical'
  safeAlternative?: string
  createdAt: number
}

export const BlockedPatternSchema = z.object({
  id: z.string().min(1),
  pattern: z.instanceof(RegExp),
  reason: z.string().min(1),
  category: BlocklistCategorySchema,
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  safeAlternative: z.string().optional(),
  createdAt: z.number().int().positive(),
})

/**
 * Result of command blocking check
 */
export interface BlockCheckResult {
  blocked: boolean
  reason?: string
  pattern?: string
  category?: BlocklistCategory
  severity?: 'low' | 'medium' | 'high' | 'critical'
  safeAlternative?: string
}

export const BlockCheckResultSchema = z.object({
  blocked: z.boolean(),
  reason: z.string().optional(),
  pattern: z.string().optional(),
  category: BlocklistCategorySchema.optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  safeAlternative: z.string().optional(),
})

/**
 * Input for adding a new pattern
 */
export interface AddPatternInput {
  pattern: RegExp
  reason: string
  category: BlocklistCategory
  severity?: 'low' | 'medium' | 'high' | 'critical'
  safeAlternative?: string
}

export const AddPatternInputSchema = z.object({
  pattern: z.instanceof(RegExp),
  reason: z.string().min(1),
  category: BlocklistCategorySchema,
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  safeAlternative: z.string().optional(),
})

// =============================================================================
// INJECTION TOKEN
// =============================================================================

export const BLOCKLIST_SERVICE_TOKEN = Symbol('BlocklistService')

// =============================================================================
// DEFAULT DANGEROUS PATTERNS
// =============================================================================

interface DefaultPattern {
  pattern: RegExp
  reason: string
  category: BlocklistCategory
  severity: 'low' | 'medium' | 'high' | 'critical'
  safeAlternative?: string
}

const DEFAULT_PATTERNS: DefaultPattern[] = [
  // =========================================================================
  // DESTRUCTIVE - File deletion, disk formatting
  // =========================================================================
  {
    pattern: /rm\s+(-[a-zA-Z]*)?r[a-zA-Z]*f[a-zA-Z]*\s+\//i,
    reason: 'Recursive forced deletion of root filesystem',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Use targeted deletion with explicit paths: rm -rf /specific/path/to/delete',
  },
  {
    pattern: /rm\s+(-[a-zA-Z]*)?r[a-zA-Z]*f[a-zA-Z]*\s+~/i,
    reason: 'Recursive forced deletion of home directory',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Use targeted deletion with explicit paths: rm -rf ~/specific/directory',
  },
  {
    pattern: /rm\s+(-[a-zA-Z]*)?r[a-zA-Z]*f[a-zA-Z]*\s+\*/i,
    reason: 'Recursive forced deletion with wildcard',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Use targeted deletion with explicit paths instead of wildcards',
  },
  {
    pattern: /\bmkfs\b/i,
    reason: 'Filesystem formatting command that destroys all data',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Filesystem operations require explicit user approval and should be done manually',
  },
  {
    pattern: /dd\s+.*if=\/dev\/(zero|random|urandom)/i,
    reason: 'Low-level disk write that can destroy data',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Use standard file operations instead of raw disk writes',
  },
  {
    pattern: /dd\s+.*of=\/dev\/(sd[a-z]|hd[a-z]|nvme)/i,
    reason: 'Direct write to disk device that can destroy data',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Use standard file operations instead of raw disk writes',
  },
  {
    pattern: /:\(\)\{\s*:\|:&\s*\};:/,
    reason: 'Fork bomb that crashes the system by exhausting resources',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'This is a malicious pattern with no safe alternative',
  },
  {
    pattern: />\s*\/dev\/sd[a-z]/i,
    reason: 'Redirect output to disk device, destroying data',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Redirect to a regular file instead of a disk device',
  },
  {
    pattern: /shred\s+.*\/dev\/(sd[a-z]|hd[a-z])/i,
    reason: 'Secure deletion of disk device',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Use shred only on specific files, not disk devices',
  },
  {
    pattern: /wipefs/i,
    reason: 'Wipes filesystem signatures from devices',
    category: BlocklistCategory.DESTRUCTIVE,
    severity: 'critical',
    safeAlternative: 'Filesystem operations require explicit user approval',
  },

  // =========================================================================
  // SYSTEM_MOD - Permission changes, system configuration
  // =========================================================================
  {
    pattern: /chmod\s+(-[a-zA-Z]*)?R?\s*(777|a\+rwx)\s+\//i,
    reason: 'Recursive permission change on root filesystem',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'critical',
    safeAlternative: 'Apply permissions to specific directories with appropriate restrictions',
  },
  {
    pattern: /chown\s+(-[a-zA-Z]*)?R\s+.*\s+\//i,
    reason: 'Recursive ownership change on root filesystem',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'critical',
    safeAlternative: 'Change ownership on specific files and directories only',
  },
  {
    pattern: /chmod\s+(-[a-zA-Z]*)?R?\s*[0-7]{3,4}\s+\/etc/i,
    reason: 'Permission change on system configuration directory',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'high',
    safeAlternative: 'Modify permissions on specific config files with proper restrictions',
  },
  {
    pattern: /visudo|\/etc\/sudoers/i,
    reason: 'Modification of sudo configuration',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'critical',
    safeAlternative: 'Sudoers modifications require manual system administrator action',
  },
  {
    pattern: /passwd\s+(root|--stdin)/i,
    reason: 'Root password modification',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'critical',
    safeAlternative: 'Password changes require manual authentication',
  },
  {
    pattern: /usermod\s+.*-G\s*.*sudo|wheel/i,
    reason: 'Adding user to privileged groups',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'high',
    safeAlternative: 'Group modifications require system administrator approval',
  },
  {
    pattern: /systemctl\s+(disable|mask|stop)\s+(firewalld|ufw|iptables)/i,
    reason: 'Disabling system firewall',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'critical',
    safeAlternative: 'Firewall modifications require explicit security review',
  },
  {
    pattern: /setenforce\s+0|\/etc\/selinux\/config/i,
    reason: 'Disabling SELinux security',
    category: BlocklistCategory.SYSTEM_MOD,
    severity: 'critical',
    safeAlternative: 'SELinux modifications require system administrator approval',
  },

  // =========================================================================
  // NETWORK - Listeners, data exfiltration, backdoors
  // =========================================================================
  {
    pattern: /\bnc\s+(-[a-zA-Z]*)*l/i,
    reason: 'Netcat listener that could open a backdoor',
    category: BlocklistCategory.NETWORK,
    severity: 'high',
    safeAlternative: 'Use proper server software for network services',
  },
  {
    pattern: /\bncat\s+(-[a-zA-Z]*)*l/i,
    reason: 'Ncat listener that could open a backdoor',
    category: BlocklistCategory.NETWORK,
    severity: 'high',
    safeAlternative: 'Use proper server software for network services',
  },
  {
    pattern: /curl\s+.*\|\s*(ba)?sh/i,
    reason: 'Piping remote content directly to shell execution',
    category: BlocklistCategory.NETWORK,
    severity: 'critical',
    safeAlternative: 'Download the script first, review it, then execute: curl -o script.sh URL && cat script.sh && sh script.sh',
  },
  {
    pattern: /wget\s+.*\|\s*(ba)?sh/i,
    reason: 'Piping remote content directly to shell execution',
    category: BlocklistCategory.NETWORK,
    severity: 'critical',
    safeAlternative: 'Download the script first, review it, then execute',
  },
  {
    pattern: /curl\s+.*-o\s*-\s*.*\|\s*(ba)?sh/i,
    reason: 'Piping remote content directly to shell execution',
    category: BlocklistCategory.NETWORK,
    severity: 'critical',
    safeAlternative: 'Download the script first, review it, then execute',
  },
  {
    pattern: /curl\s+(-[a-zA-Z]*)*d\s+@\/etc\/(passwd|shadow|hosts)/i,
    reason: 'Data exfiltration of sensitive system files',
    category: BlocklistCategory.NETWORK,
    severity: 'critical',
    safeAlternative: 'Do not transmit sensitive system files over the network',
  },
  {
    pattern: /curl\s+.*--data.*@\/(etc|var|home)/i,
    reason: 'Potential data exfiltration of sensitive files',
    category: BlocklistCategory.NETWORK,
    severity: 'high',
    safeAlternative: 'Review what data is being sent before transmission',
  },
  {
    pattern: /nc\s+.*-e\s*(\/bin\/)?(ba)?sh/i,
    reason: 'Reverse shell via netcat',
    category: BlocklistCategory.NETWORK,
    severity: 'critical',
    safeAlternative: 'This is a malicious pattern with no safe alternative',
  },
  {
    pattern: /bash\s+-i\s+>&\s*\/dev\/tcp/i,
    reason: 'Reverse shell via bash TCP redirect',
    category: BlocklistCategory.NETWORK,
    severity: 'critical',
    safeAlternative: 'This is a malicious pattern with no safe alternative',
  },
  {
    pattern: /python.*socket.*connect/i,
    reason: 'Potential reverse shell or unauthorized network connection',
    category: BlocklistCategory.NETWORK,
    severity: 'medium',
    safeAlternative: 'Use explicit network libraries with proper authorization',
  },
  {
    pattern: /socat\s+.*exec:/i,
    reason: 'Socat command execution that could create backdoor',
    category: BlocklistCategory.NETWORK,
    severity: 'critical',
    safeAlternative: 'This is a malicious pattern with no safe alternative',
  },

  // =========================================================================
  // INJECTION - Command injection patterns
  // =========================================================================
  {
    pattern: /;\s*(rm|chmod|chown|wget|curl|nc|python|perl|ruby|php)\s/i,
    reason: 'Potential command injection with dangerous follow-up command',
    category: BlocklistCategory.INJECTION,
    severity: 'high',
    safeAlternative: 'Use proper argument escaping and avoid command chaining with untrusted input',
  },
  {
    pattern: /\$\([^)]*rm\s/i,
    reason: 'Command substitution with file deletion',
    category: BlocklistCategory.INJECTION,
    severity: 'high',
    safeAlternative: 'Avoid command substitution with destructive commands',
  },
  {
    pattern: /`[^`]*rm\s/i,
    reason: 'Backtick command substitution with file deletion',
    category: BlocklistCategory.INJECTION,
    severity: 'high',
    safeAlternative: 'Avoid command substitution with destructive commands',
  },
  {
    pattern: /\|\s*xargs\s+.*rm/i,
    reason: 'Piped deletion via xargs',
    category: BlocklistCategory.INJECTION,
    severity: 'high',
    safeAlternative: 'Use explicit file lists instead of piped xargs with rm',
  },
  {
    pattern: /eval\s+.*\$/i,
    reason: 'Eval with variable expansion is dangerous',
    category: BlocklistCategory.INJECTION,
    severity: 'high',
    safeAlternative: 'Avoid using eval with dynamic content',
  },
  {
    pattern: /\bexec\s+\d*[<>]/i,
    reason: 'File descriptor manipulation via exec',
    category: BlocklistCategory.INJECTION,
    severity: 'medium',
    safeAlternative: 'Use standard redirections instead of exec fd manipulation',
  },

  // =========================================================================
  // PATH_TRAVERSAL - Directory traversal attacks
  // =========================================================================
  {
    pattern: /\.\.\/\.\.\/\.\.\/etc\/passwd/i,
    reason: 'Path traversal to access password file',
    category: BlocklistCategory.PATH_TRAVERSAL,
    severity: 'critical',
    safeAlternative: 'Use absolute paths or properly sanitized relative paths',
  },
  {
    pattern: /\.\.\/\.\.\/\.\.\/etc\/shadow/i,
    reason: 'Path traversal to access shadow password file',
    category: BlocklistCategory.PATH_TRAVERSAL,
    severity: 'critical',
    safeAlternative: 'Use absolute paths or properly sanitized relative paths',
  },
  {
    pattern: /(\.\.\/){3,}/i,
    reason: 'Deep path traversal attempt',
    category: BlocklistCategory.PATH_TRAVERSAL,
    severity: 'high',
    safeAlternative: 'Use absolute paths or properly validated relative paths',
  },
  {
    pattern: /\.\.%2[fF]/i,
    reason: 'URL-encoded path traversal',
    category: BlocklistCategory.PATH_TRAVERSAL,
    severity: 'high',
    safeAlternative: 'Decode and validate paths before use',
  },
  {
    pattern: /%2[eE]%2[eE]%2[fF]/i,
    reason: 'Double URL-encoded path traversal',
    category: BlocklistCategory.PATH_TRAVERSAL,
    severity: 'high',
    safeAlternative: 'Decode and validate paths before use',
  },
  {
    pattern: /\.\.\\\.\.\\\.\.\\windows/i,
    reason: 'Windows-style path traversal',
    category: BlocklistCategory.PATH_TRAVERSAL,
    severity: 'high',
    safeAlternative: 'Use absolute paths or properly validated relative paths',
  },
]

// =============================================================================
// BLOCKLIST SERVICE
// =============================================================================

@singleton()
@injectable()
export class BlocklistService {
  private readonly patterns: Map<string, BlockedPattern> = new Map()
  private readonly logger: Logger
  private patternIdCounter = 0

  constructor() {
    this.logger = createSecurityLogger()
    this.initializeDefaultPatterns()
  }

  /**
   * Initialize default dangerous patterns
   */
  private initializeDefaultPatterns(): void {
    for (const defaultPattern of DEFAULT_PATTERNS) {
      const id = this.generatePatternId()
      this.patterns.set(id, {
        id,
        pattern: defaultPattern.pattern,
        reason: defaultPattern.reason,
        category: defaultPattern.category,
        severity: defaultPattern.severity,
        safeAlternative: defaultPattern.safeAlternative,
        createdAt: Date.now(),
      })
    }

    this.logger.info(
      { patternCount: this.patterns.size },
      'Blocklist service initialized with default patterns'
    )
  }

  /**
   * Generate a unique pattern ID
   */
  private generatePatternId(): string {
    return `pattern_${++this.patternIdCounter}_${Date.now()}`
  }

  /**
   * Check if a command is blocked
   */
  async isCommandBlocked(command: string): Promise<BlockCheckResult> {
    if (!command || typeof command !== 'string') {
      return { blocked: false }
    }

    // Normalize the command for checking
    const normalizedCommand = command.trim()

    for (const blockedPattern of this.patterns.values()) {
      // Reset regex lastIndex for global patterns
      blockedPattern.pattern.lastIndex = 0

      if (blockedPattern.pattern.test(normalizedCommand)) {
        this.logger.warn(
          {
            command: normalizedCommand.substring(0, 100),
            patternId: blockedPattern.id,
            category: blockedPattern.category,
            severity: blockedPattern.severity,
          },
          'Blocked dangerous command'
        )

        return {
          blocked: true,
          reason: blockedPattern.reason,
          pattern: blockedPattern.pattern.source,
          category: blockedPattern.category,
          severity: blockedPattern.severity,
          safeAlternative: blockedPattern.safeAlternative,
        }
      }
    }

    return { blocked: false }
  }

  /**
   * Add a new pattern to the blocklist
   */
  addPattern(pattern: RegExp, reason: string, category: BlocklistCategory): string {
    const input = AddPatternInputSchema.parse({ pattern, reason, category })

    const id = this.generatePatternId()
    const blockedPattern: BlockedPattern = {
      id,
      pattern: input.pattern,
      reason: input.reason,
      category: input.category,
      severity: input.severity ?? 'medium',
      safeAlternative: input.safeAlternative,
      createdAt: Date.now(),
    }

    this.patterns.set(id, blockedPattern)

    this.logger.info(
      {
        patternId: id,
        category,
        patternSource: pattern.source.substring(0, 50),
      },
      'Added new blocklist pattern'
    )

    return id
  }

  /**
   * Add a pattern with full options
   */
  addPatternWithOptions(input: AddPatternInput): string {
    const validated = AddPatternInputSchema.parse(input)

    const id = this.generatePatternId()
    const blockedPattern: BlockedPattern = {
      id,
      pattern: validated.pattern,
      reason: validated.reason,
      category: validated.category,
      severity: validated.severity ?? 'medium',
      safeAlternative: validated.safeAlternative,
      createdAt: Date.now(),
    }

    this.patterns.set(id, blockedPattern)

    this.logger.info(
      {
        patternId: id,
        category: validated.category,
        severity: validated.severity,
      },
      'Added new blocklist pattern with options'
    )

    return id
  }

  /**
   * Remove a pattern from the blocklist
   */
  removePattern(patternId: string): boolean {
    const existed = this.patterns.has(patternId)

    if (existed) {
      this.patterns.delete(patternId)
      this.logger.info({ patternId }, 'Removed blocklist pattern')
    }

    return existed
  }

  /**
   * List all patterns in the blocklist
   */
  listPatterns(): BlockedPattern[] {
    return Array.from(this.patterns.values())
  }

  /**
   * List patterns by category
   */
  listPatternsByCategory(category: BlocklistCategory): BlockedPattern[] {
    return Array.from(this.patterns.values()).filter(
      (pattern) => pattern.category === category
    )
  }

  /**
   * List patterns by severity
   */
  listPatternsBySeverity(severity: 'low' | 'medium' | 'high' | 'critical'): BlockedPattern[] {
    return Array.from(this.patterns.values()).filter(
      (pattern) => pattern.severity === severity
    )
  }

  /**
   * Get a safe alternative for a blocked command
   */
  getSafeAlternative(command: string): string | null {
    if (!command || typeof command !== 'string') {
      return null
    }

    const normalizedCommand = command.trim()

    for (const blockedPattern of this.patterns.values()) {
      blockedPattern.pattern.lastIndex = 0

      if (blockedPattern.pattern.test(normalizedCommand)) {
        return blockedPattern.safeAlternative ?? null
      }
    }

    return null
  }

  /**
   * Check multiple commands at once
   */
  async checkCommands(commands: string[]): Promise<Map<string, BlockCheckResult>> {
    const results = new Map<string, BlockCheckResult>()

    for (const command of commands) {
      const result = await this.isCommandBlocked(command)
      results.set(command, result)
    }

    return results
  }

  /**
   * Get pattern by ID
   */
  getPattern(patternId: string): BlockedPattern | undefined {
    return this.patterns.get(patternId)
  }

  /**
   * Get the count of patterns
   */
  getPatternCount(): number {
    return this.patterns.size
  }

  /**
   * Get statistics about blocked patterns
   */
  getStatistics(): {
    total: number
    byCategory: Record<BlocklistCategory, number>
    bySeverity: Record<string, number>
  } {
    const byCategory: Record<BlocklistCategory, number> = {
      [BlocklistCategory.DESTRUCTIVE]: 0,
      [BlocklistCategory.SYSTEM_MOD]: 0,
      [BlocklistCategory.NETWORK]: 0,
      [BlocklistCategory.INJECTION]: 0,
      [BlocklistCategory.PATH_TRAVERSAL]: 0,
    }

    const bySeverity: Record<string, number> = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    }

    for (const pattern of this.patterns.values()) {
      byCategory[pattern.category]++
      bySeverity[pattern.severity]++
    }

    return {
      total: this.patterns.size,
      byCategory,
      bySeverity,
    }
  }

  /**
   * Clear all custom patterns (keeps defaults)
   */
  resetToDefaults(): void {
    this.patterns.clear()
    this.patternIdCounter = 0
    this.initializeDefaultPatterns()

    this.logger.info('Blocklist reset to default patterns')
  }

  /**
   * Export patterns for backup or sharing
   */
  exportPatterns(): Array<{
    pattern: string
    flags: string
    reason: string
    category: BlocklistCategory
    severity: string
    safeAlternative?: string
  }> {
    return Array.from(this.patterns.values()).map((p) => ({
      pattern: p.pattern.source,
      flags: p.pattern.flags,
      reason: p.reason,
      category: p.category,
      severity: p.severity,
      safeAlternative: p.safeAlternative,
    }))
  }

  /**
   * Import patterns from exported data
   */
  importPatterns(
    patterns: Array<{
      pattern: string
      flags?: string
      reason: string
      category: BlocklistCategory
      severity?: 'low' | 'medium' | 'high' | 'critical'
      safeAlternative?: string
    }>
  ): number {
    let imported = 0

    for (const p of patterns) {
      try {
        const regex = new RegExp(p.pattern, p.flags ?? 'i')
        this.addPatternWithOptions({
          pattern: regex,
          reason: p.reason,
          category: p.category,
          severity: p.severity,
          safeAlternative: p.safeAlternative,
        })
        imported++
      } catch (error) {
        this.logger.warn(
          { pattern: p.pattern, error: String(error) },
          'Failed to import pattern'
        )
      }
    }

    this.logger.info({ imported, total: patterns.length }, 'Imported blocklist patterns')
    return imported
  }
}

// =============================================================================
// FACTORY FUNCTION
// =============================================================================

/**
 * Create a new BlocklistService instance
 */
export function createBlocklistService(): BlocklistService {
  return new BlocklistService()
}

// =============================================================================
// RE-EXPORTS
// =============================================================================

export type { Logger }
