/**
 * Secret Leak Scanner
 *
 * Comprehensive scanner for detecting secrets, API keys, tokens, passwords,
 * private keys, and connection strings in content. Uses pattern matching
 * combined with entropy analysis for high-confidence detection.
 *
 * Based on IronClaw security patterns with defense-in-depth approach.
 */

import 'reflect-metadata'
import { injectable, singleton } from 'tsyringe'
import { z } from 'zod'
import {
  type SecretPattern,
  type SecretMatch,
  SecretType,
  SecretSeverity,
  ALL_SECRET_PATTERNS,
  getEnabledPatterns,
  getHighestSeverity,
  compareSeverity,
  SEVERITY_RANK,
} from './patterns.js'
import { ThreatLevel } from '../../core/interfaces/index.js'

// =============================================================================
// Types and Schemas
// =============================================================================

/**
 * Scanner configuration
 */
export const LeakScannerConfigSchema = z.object({
  /** Enable entropy-based detection */
  enableEntropyDetection: z.boolean().default(true),

  /** Default entropy threshold for high-entropy string detection */
  defaultEntropyThreshold: z.number().min(0).max(8).default(4.0),

  /** Minimum string length for entropy analysis */
  minEntropyStringLength: z.number().int().positive().default(8),

  /** Maximum string length for entropy analysis */
  maxEntropyStringLength: z.number().int().positive().default(1000),

  /** Enable context keyword matching for better accuracy */
  enableContextMatching: z.boolean().default(true),

  /** Number of characters around match for context analysis */
  contextWindow: z.number().int().positive().default(50),

  /** Additional custom patterns to include */
  customPatterns: z.array(z.unknown()).default([]),

  /** Pattern IDs to exclude from scanning */
  excludePatternIds: z.array(z.string()).default([]),

  /** Automatically redact detected secrets in output */
  autoRedact: z.boolean().default(true),

  /** Include line/column numbers in results */
  includePositionInfo: z.boolean().default(true),
})

export type LeakScannerConfig = z.infer<typeof LeakScannerConfigSchema>

/**
 * Result of a leak scan
 */
export const LeakScanResultSchema = z.object({
  /** Whether the content is safe (no leaks detected) */
  safe: z.boolean(),

  /** List of detected leaks */
  leaksDetected: z.array(
    z.object({
      type: z.string(),
      pattern: z.string(),
      location: z.string(),
      severity: z.nativeEnum(ThreatLevel),
      redactedValue: z.string(),
    })
  ),

  /** Content with secrets redacted (if autoRedact enabled) */
  redactedContent: z.string().optional(),

  /** Summary statistics */
  summary: z.object({
    totalLeaks: z.number().int().nonnegative(),
    criticalCount: z.number().int().nonnegative(),
    highCount: z.number().int().nonnegative(),
    mediumCount: z.number().int().nonnegative(),
    lowCount: z.number().int().nonnegative(),
    highestSeverity: z.nativeEnum(ThreatLevel),
  }),

  /** Scan duration in milliseconds */
  scanDurationMs: z.number().nonnegative(),
})

export type LeakScanResult = z.infer<typeof LeakScanResultSchema>

/**
 * High-entropy string detection result
 */
export interface EntropyAnalysisResult {
  value: string
  entropy: number
  isHighEntropy: boolean
  startIndex: number
  endIndex: number
}

// =============================================================================
// Entropy Calculation
// =============================================================================

/**
 * Calculate Shannon entropy of a string
 *
 * Entropy measures the randomness/unpredictability of a string.
 * Higher entropy (closer to 8 bits) indicates more random content,
 * which is characteristic of secrets and cryptographic keys.
 *
 * @param str - The string to analyze
 * @returns Entropy value between 0 and 8 bits
 */
export function calculateEntropy(str: string): number {
  if (!str || str.length === 0) {
    return 0
  }

  // Count character frequencies
  const frequencies = new Map<string, number>()
  for (const char of str) {
    frequencies.set(char, (frequencies.get(char) || 0) + 1)
  }

  // Calculate Shannon entropy
  const length = str.length
  let entropy = 0

  for (const count of frequencies.values()) {
    const probability = count / length
    if (probability > 0) {
      entropy -= probability * Math.log2(probability)
    }
  }

  return entropy
}

/**
 * Check if a string has high entropy (likely a secret)
 *
 * @param str - The string to check
 * @param threshold - Entropy threshold (default: 4.0 bits)
 * @returns true if the string has high entropy
 */
export function isHighEntropy(str: string, threshold = 4.0): boolean {
  if (!str || str.length < 8) {
    return false
  }

  const entropy = calculateEntropy(str)
  return entropy >= threshold
}

/**
 * Find high-entropy strings in content
 *
 * @param content - The content to analyze
 * @param config - Scanner configuration
 * @returns Array of high-entropy string detections
 */
export function findHighEntropyStrings(
  content: string,
  config: Partial<LeakScannerConfig> = {}
): EntropyAnalysisResult[] {
  const cfg = LeakScannerConfigSchema.parse(config)
  const results: EntropyAnalysisResult[] = []

  // Pattern to find potential secret strings (alphanumeric + common secret chars)
  const potentialSecretPattern = /[a-zA-Z0-9+/=_-]{8,}/g

  let match: RegExpExecArray | null
  while ((match = potentialSecretPattern.exec(content)) !== null) {
    const value = match[0]

    // Skip if too short or too long
    if (value.length < cfg.minEntropyStringLength || value.length > cfg.maxEntropyStringLength) {
      continue
    }

    // Skip common non-secret patterns
    if (isLikelyFalsePositive(value)) {
      continue
    }

    const entropy = calculateEntropy(value)
    const isHigh = entropy >= cfg.defaultEntropyThreshold

    if (isHigh) {
      results.push({
        value,
        entropy,
        isHighEntropy: true,
        startIndex: match.index,
        endIndex: match.index + value.length,
      })
    }
  }

  return results
}

/**
 * Check if a string is likely a false positive (common non-secret patterns)
 */
function isLikelyFalsePositive(str: string): boolean {
  // Common false positive patterns
  const falsePositivePatterns = [
    /^[0-9]+$/,                              // Pure numbers
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i, // UUID (without context)
    /^(?:true|false|null|undefined)$/i,      // Boolean/null literals
    /^[A-Z_]+$/,                             // All caps with underscores (env var names)
    /^(?:https?|ftp|file):\/\//i,            // URL protocols
    /^(?:localhost|127\.0\.0\.1)$/i,         // Localhost
    /^(?:function|class|const|let|var|if|else|for|while|return)$/i, // Keywords
  ]

  return falsePositivePatterns.some((pattern) => pattern.test(str))
}

// =============================================================================
// Leak Scanner Class
// =============================================================================

/**
 * LeakScanner - Comprehensive secret detection scanner
 *
 * Features:
 * - Pattern matching for 40+ known secret formats
 * - Entropy-based detection for unknown secrets
 * - Context-aware matching for better accuracy
 * - Automatic secret redaction
 * - Position tracking for precise location
 * - Confidence scoring
 */
@singleton()
@injectable()
export class LeakScanner {
  private readonly config: LeakScannerConfig
  private readonly patterns: SecretPattern[]
  private initialized = false

  constructor(config?: Partial<LeakScannerConfig>) {
    this.config = LeakScannerConfigSchema.parse(config ?? {})
    this.patterns = this.buildPatternList()
    this.initialized = true
  }

  /**
   * Build the list of patterns to use for scanning
   */
  private buildPatternList(): SecretPattern[] {
    let patterns = getEnabledPatterns()

    // Exclude specified patterns
    if (this.config.excludePatternIds.length > 0) {
      const excludeSet = new Set(this.config.excludePatternIds)
      patterns = patterns.filter((p: SecretPattern) => !excludeSet.has(p.id))
    }

    // Add custom patterns
    if (this.config.customPatterns.length > 0) {
      patterns = [...patterns, ...(this.config.customPatterns as SecretPattern[])]
    }

    return patterns
  }

  /**
   * Check if the scanner is initialized
   */
  isInitialized(): boolean {
    return this.initialized
  }

  /**
   * Scan content for secret leaks
   *
   * @param content - The content to scan
   * @returns Scan result with detected leaks and redacted content
   */
  scanForSecretLeaks(content: string): LeakScanResult {
    const startTime = performance.now()
    const matches: SecretMatch[] = []

    // Phase 1: Pattern-based detection
    for (const pattern of this.patterns) {
      const patternMatches = this.scanWithPattern(content, pattern)
      matches.push(...patternMatches)
    }

    // Phase 2: Entropy-based detection (if enabled)
    if (this.config.enableEntropyDetection) {
      const entropyMatches = this.scanWithEntropy(content, matches)
      matches.push(...entropyMatches)
    }

    // Deduplicate overlapping matches (keep higher severity)
    const deduplicatedMatches = this.deduplicateMatches(matches)

    // Generate redacted content
    let redactedContent: string | undefined
    if (this.config.autoRedact && deduplicatedMatches.length > 0) {
      redactedContent = this.redactContent(content, deduplicatedMatches)
    }

    // Build result
    const scanDurationMs = performance.now() - startTime

    // Convert to LeakScanResult format
    const leaksDetected = deduplicatedMatches.map((match) => ({
      type: match.type,
      pattern: match.patternId,
      location: this.formatLocation(match),
      severity: this.mapSeverityToThreatLevel(match.severity),
      redactedValue: match.redactedValue,
    }))

    // Calculate summary
    const summary = {
      totalLeaks: deduplicatedMatches.length,
      criticalCount: deduplicatedMatches.filter((m) => m.severity === SecretSeverity.CRITICAL).length,
      highCount: deduplicatedMatches.filter((m) => m.severity === SecretSeverity.HIGH).length,
      mediumCount: deduplicatedMatches.filter((m) => m.severity === SecretSeverity.MEDIUM).length,
      lowCount: deduplicatedMatches.filter((m) => m.severity === SecretSeverity.LOW).length,
      highestSeverity: this.mapSeverityToThreatLevel(getHighestSeverity(deduplicatedMatches)),
    }

    return {
      safe: deduplicatedMatches.length === 0,
      leaksDetected,
      redactedContent,
      summary,
      scanDurationMs,
    }
  }

  /**
   * Scan content with a specific pattern
   */
  private scanWithPattern(content: string, pattern: SecretPattern): SecretMatch[] {
    const matches: SecretMatch[] = []

    // Reset regex lastIndex for global patterns
    pattern.pattern.lastIndex = 0

    let match: RegExpExecArray | null
    while ((match = pattern.pattern.exec(content)) !== null) {
      const matchedValue = match[0]
      const startIndex = match.index
      const endIndex = startIndex + matchedValue.length

      // Check for false positives
      if (this.isFalsePositive(matchedValue, pattern, content, startIndex)) {
        continue
      }

      // Check entropy threshold if specified
      if (pattern.minEntropy !== undefined) {
        const entropy = calculateEntropy(matchedValue)
        if (entropy < pattern.minEntropy) {
          continue
        }
      }

      // Check context keywords if specified
      if (pattern.contextKeywords && this.config.enableContextMatching) {
        if (!this.hasContextKeyword(content, startIndex, pattern.contextKeywords)) {
          continue
        }
      }

      // Calculate confidence score
      const confidence = this.calculateConfidence(matchedValue, pattern)

      // Get position info
      const { line, column } = this.config.includePositionInfo
        ? this.getLineAndColumn(content, startIndex)
        : { line: undefined, column: undefined }

      matches.push({
        patternId: pattern.id,
        patternName: pattern.name,
        type: pattern.type,
        severity: pattern.severity,
        matchedValue,
        redactedValue: this.createRedactedValue(matchedValue, pattern),
        startIndex,
        endIndex,
        line,
        column,
        confidence,
        entropy: calculateEntropy(matchedValue),
      })

      // Prevent infinite loop on zero-width matches
      if (match.index === pattern.pattern.lastIndex) {
        pattern.pattern.lastIndex++
      }
    }

    return matches
  }

  /**
   * Scan content using entropy analysis
   */
  private scanWithEntropy(content: string, existingMatches: SecretMatch[]): SecretMatch[] {
    const matches: SecretMatch[] = []

    // Find high-entropy strings
    const entropyResults = findHighEntropyStrings(content, this.config)

    // Convert to matches, excluding already detected regions
    for (const result of entropyResults) {
      // Check if this region is already covered by a pattern match
      const isAlreadyDetected = existingMatches.some(
        (m) =>
          (result.startIndex >= m.startIndex && result.startIndex < m.endIndex) ||
          (result.endIndex > m.startIndex && result.endIndex <= m.endIndex)
      )

      if (isAlreadyDetected) {
        continue
      }

      // Check for context keywords to reduce false positives
      const hasContext =
        !this.config.enableContextMatching ||
        this.hasContextKeyword(content, result.startIndex, [
          'secret',
          'key',
          'token',
          'password',
          'api',
          'auth',
          'credential',
          'private',
        ])

      if (!hasContext) {
        continue
      }

      const { line, column } = this.config.includePositionInfo
        ? this.getLineAndColumn(content, result.startIndex)
        : { line: undefined, column: undefined }

      matches.push({
        patternId: 'entropy-detection',
        patternName: 'High-Entropy String',
        type: SecretType.OTHER,
        severity: SecretSeverity.MEDIUM,
        matchedValue: result.value,
        redactedValue: `[HIGH_ENTROPY:${result.entropy.toFixed(2)}]`,
        startIndex: result.startIndex,
        endIndex: result.endIndex,
        line,
        column,
        confidence: Math.min(0.5 + (result.entropy - this.config.defaultEntropyThreshold) * 0.1, 0.9),
        entropy: result.entropy,
      })
    }

    return matches
  }

  /**
   * Check if a match is a false positive
   */
  private isFalsePositive(
    matchedValue: string,
    pattern: SecretPattern,
    _content: string,
    _startIndex: number
  ): boolean {
    // Check pattern-specific false positive patterns
    if (pattern.falsePositivePatterns) {
      for (const fpPattern of pattern.falsePositivePatterns) {
        fpPattern.lastIndex = 0
        if (fpPattern.test(matchedValue)) {
          return true
        }
      }
    }

    // Common false positives
    const commonFalsePositives = [
      /^(?:example|test|dummy|fake|sample|placeholder)/i,
      /^x{8,}$/i,                              // xxxxxxxx
      /^0{8,}$/,                               // 00000000
      /^1{8,}$/,                               // 11111111
      /^(?:your|my)?[_-]?(?:api|secret)[_-]?key[_-]?here$/i,
    ]

    return commonFalsePositives.some((fp) => fp.test(matchedValue))
  }

  /**
   * Check if context keywords are present near the match
   */
  private hasContextKeyword(content: string, startIndex: number, keywords: string[]): boolean {
    const windowStart = Math.max(0, startIndex - this.config.contextWindow)
    const windowEnd = Math.min(content.length, startIndex + this.config.contextWindow)
    const context = content.slice(windowStart, windowEnd).toLowerCase()

    return keywords.some((keyword) => context.includes(keyword.toLowerCase()))
  }

  /**
   * Calculate confidence score for a match
   */
  private calculateConfidence(matchedValue: string, pattern: SecretPattern): number {
    let confidence = 0.7 // Base confidence for pattern match

    // Increase confidence based on entropy
    const entropy = calculateEntropy(matchedValue)
    if (entropy >= 4.5) {
      confidence += 0.15
    } else if (entropy >= 3.5) {
      confidence += 0.1
    }

    // Increase confidence for longer matches
    if (matchedValue.length >= 32) {
      confidence += 0.05
    }

    // Increase confidence for critical severity patterns
    if (pattern.severity === SecretSeverity.CRITICAL) {
      confidence += 0.05
    }

    return Math.min(confidence, 1.0)
  }

  /**
   * Create a redacted value for display
   */
  private createRedactedValue(matchedValue: string, pattern: SecretPattern): string {
    if (matchedValue.length <= 8) {
      return pattern.redactionMask
    }

    // Show first few and last few characters
    const prefix = matchedValue.slice(0, 4)
    const suffix = matchedValue.slice(-4)
    return `${prefix}...${suffix}`
  }

  /**
   * Get line and column number for a position
   */
  private getLineAndColumn(content: string, index: number): { line: number; column: number } {
    const lines = content.slice(0, index).split('\n')
    const line = lines.length
    const column = (lines[lines.length - 1]?.length ?? 0) + 1
    return { line, column }
  }

  /**
   * Format location string for display
   */
  private formatLocation(match: SecretMatch): string {
    if (match.line !== undefined && match.column !== undefined) {
      return `line ${match.line}, column ${match.column}`
    }
    return `position ${match.startIndex}-${match.endIndex}`
  }

  /**
   * Deduplicate overlapping matches, keeping higher severity
   */
  private deduplicateMatches(matches: SecretMatch[]): SecretMatch[] {
    if (matches.length <= 1) {
      return matches
    }

    // Sort by start index, then by severity (descending)
    const sorted = [...matches].sort((a, b) => {
      if (a.startIndex !== b.startIndex) {
        return a.startIndex - b.startIndex
      }
      return compareSeverity(b.severity, a.severity)
    })

    const result: SecretMatch[] = []
    let lastEnd = -1

    for (const match of sorted) {
      // Check if this match overlaps with the last added match
      if (match.startIndex >= lastEnd) {
        result.push(match)
        lastEnd = match.endIndex
      } else if (compareSeverity(match.severity, result[result.length - 1].severity) > 0) {
        // Higher severity match overlapping - replace
        result[result.length - 1] = match
        lastEnd = match.endIndex
      }
    }

    return result
  }

  /**
   * Redact secrets from content
   */
  private redactContent(content: string, matches: SecretMatch[]): string {
    if (matches.length === 0) {
      return content
    }

    // Sort matches by start index (descending) to process from end to start
    const sorted = [...matches].sort((a, b) => b.startIndex - a.startIndex)

    let redacted = content
    for (const match of sorted) {
      const before = redacted.slice(0, match.startIndex)
      const after = redacted.slice(match.endIndex)
      redacted = before + match.redactedValue + after
    }

    return redacted
  }

  /**
   * Map SecretSeverity to ThreatLevel
   */
  private mapSeverityToThreatLevel(severity: SecretSeverity): ThreatLevel {
    const mapping: Record<SecretSeverity, ThreatLevel> = {
      [SecretSeverity.LOW]: ThreatLevel.LOW,
      [SecretSeverity.MEDIUM]: ThreatLevel.MEDIUM,
      [SecretSeverity.HIGH]: ThreatLevel.HIGH,
      [SecretSeverity.CRITICAL]: ThreatLevel.CRITICAL,
    }
    return mapping[severity]
  }

  /**
   * Get scanner configuration
   */
  getConfig(): LeakScannerConfig {
    return { ...this.config }
  }

  /**
   * Get the number of active patterns
   */
  getPatternCount(): number {
    return this.patterns.length
  }

  /**
   * Get pattern statistics
   */
  getPatternStats(): Record<string, number> {
    const stats: Record<string, number> = {
      total: this.patterns.length,
      api_key: 0,
      password: 0,
      token: 0,
      private_key: 0,
      connection_string: 0,
      other: 0,
    }

    for (const pattern of this.patterns) {
      stats[pattern.type]++
    }

    return stats
  }
}

// =============================================================================
// Factory Functions
// =============================================================================

/**
 * Create a LeakScanner instance with default configuration
 */
export function createLeakScanner(config?: Partial<LeakScannerConfig>): LeakScanner {
  return new LeakScanner(config)
}

/**
 * Create a strict LeakScanner with lower entropy threshold
 */
export function createStrictLeakScanner(): LeakScanner {
  return new LeakScanner({
    enableEntropyDetection: true,
    defaultEntropyThreshold: 3.5,
    enableContextMatching: true,
    autoRedact: true,
    includePositionInfo: true,
  })
}

/**
 * Create a lenient LeakScanner with higher thresholds
 */
export function createLenientLeakScanner(): LeakScanner {
  return new LeakScanner({
    enableEntropyDetection: false,
    enableContextMatching: true,
    autoRedact: true,
    includePositionInfo: false,
  })
}

// =============================================================================
// Utility Exports
// =============================================================================

export {
  SecretType,
  SecretSeverity,
  SecretPattern,
  SecretMatch,
  ALL_SECRET_PATTERNS,
  getEnabledPatterns,
  getHighestSeverity,
  SEVERITY_RANK,
}
