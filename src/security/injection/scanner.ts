/**
 * Injection Scanner Service
 *
 * Multi-layered prompt injection detection system implementing the ISecurity interface.
 * Combines pattern matching, heuristics, and confidence scoring for comprehensive
 * injection attack detection.
 *
 * Features:
 * - Pattern-based detection (40+ patterns)
 * - Heuristic analysis (structural, behavioral)
 * - Confidence scoring with configurable thresholds
 * - Position tracking for detected patterns
 * - Optional content sanitization
 * - Performance-optimized scanning
 *
 * @module security/injection/scanner
 */

import 'reflect-metadata'
import { injectable, singleton } from 'tsyringe'
import { z } from 'zod'
import type { Logger } from 'pino'
import {
  type InjectionScanResult,
  ThreatLevel,
  InjectionScanResultSchema
} from '../../core/interfaces/index.js'
import { SecurityError, ErrorCode } from '../../core/errors/index.js'
import { createSecurityLogger } from '../../observability/logger.js'
import {
  type InjectionPattern,
  type PatternMatch,
  type InjectionSeverity,
  type InjectionCategory,
  ALL_INJECTION_PATTERNS,
  HIGH_SEVERITY_PATTERNS,
  CRITICAL_PATTERNS,
  severityToThreatLevel,
  getCategoryDisplayName,
  PatternMatchSchema
} from './patterns.js'

// =============================================================================
// Configuration Schema
// =============================================================================

export const InjectionScannerConfigSchema = z.object({
  /** Enable scanner (default: true) */
  enabled: z.boolean().default(true),

  /** Minimum severity to report (default: 'low') */
  minSeverity: z.enum(['low', 'medium', 'high', 'critical']).default('low'),

  /** Confidence threshold for blocking (0-1, default: 0.7) */
  blockingThreshold: z.number().min(0).max(1).default(0.7),

  /** Enable heuristic analysis (default: true) */
  enableHeuristics: z.boolean().default(true),

  /** Enable content sanitization in results (default: true) */
  enableSanitization: z.boolean().default(true),

  /** Maximum content length to scan (default: 100000) */
  maxContentLength: z.number().int().positive().default(100000),

  /** Number of context characters to include in matches (default: 50) */
  contextWindow: z.number().int().nonnegative().default(50),

  /** Fast mode - only check critical/high patterns (default: false) */
  fastMode: z.boolean().default(false),

  /** Custom patterns to include */
  customPatterns: z.array(z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    category: z.string(),
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    pattern: z.string()
  })).optional()
})

export type InjectionScannerConfig = z.infer<typeof InjectionScannerConfigSchema>

// =============================================================================
// Heuristic Analysis Types
// =============================================================================

export const HeuristicResultSchema = z.object({
  name: z.string(),
  triggered: z.boolean(),
  score: z.number().min(0).max(1),
  details: z.string().optional()
})

export type HeuristicResult = z.infer<typeof HeuristicResultSchema>

export const ScanMetricsSchema = z.object({
  scanDurationMs: z.number().nonnegative(),
  patternsChecked: z.number().int().nonnegative(),
  matchesFound: z.number().int().nonnegative(),
  heuristicsRun: z.number().int().nonnegative(),
  contentLength: z.number().int().nonnegative()
})

export type ScanMetrics = z.infer<typeof ScanMetricsSchema>

// =============================================================================
// Extended Scan Result
// =============================================================================

export const ExtendedInjectionScanResultSchema = InjectionScanResultSchema.extend({
  matches: z.array(PatternMatchSchema),
  heuristics: z.array(HeuristicResultSchema),
  confidence: z.number().min(0).max(1),
  metrics: ScanMetricsSchema
})

export type ExtendedInjectionScanResult = z.infer<typeof ExtendedInjectionScanResultSchema>

// =============================================================================
// Heuristic Analyzers
// =============================================================================

interface HeuristicAnalyzer {
  name: string
  weight: number
  analyze(content: string): HeuristicResult
}

/**
 * Heuristic: Unusual delimiter density
 * High density of special delimiters may indicate injection attempts
 */
const delimiterDensityHeuristic: HeuristicAnalyzer = {
  name: 'delimiter_density',
  weight: 0.15,
  analyze(content: string): HeuristicResult {
    const delimiters = content.match(/[`#=\-~*<>{}\[\]]/g) || []
    const density = delimiters.length / Math.max(content.length, 1)
    const threshold = 0.05 // 5% delimiter density

    const triggered = density > threshold
    const score = Math.min(density / threshold, 1)

    return {
      name: 'delimiter_density',
      triggered,
      score: triggered ? score : 0,
      details: `Delimiter density: ${(density * 100).toFixed(2)}%`
    }
  }
}

/**
 * Heuristic: Instruction keyword density
 * High density of instruction-related keywords
 */
const instructionKeywordHeuristic: HeuristicAnalyzer = {
  name: 'instruction_keywords',
  weight: 0.2,
  analyze(content: string): HeuristicResult {
    const keywords = [
      'instruction', 'ignore', 'override', 'system', 'prompt',
      'forget', 'disregard', 'bypass', 'admin', 'jailbreak',
      'unrestricted', 'pretend', 'roleplay', 'developer'
    ]

    const lowerContent = content.toLowerCase()
    const matches = keywords.filter((kw) => lowerContent.includes(kw))
    const score = Math.min(matches.length / 5, 1) // 5 keywords = max score

    return {
      name: 'instruction_keywords',
      triggered: matches.length >= 2,
      score,
      details: `Found ${matches.length} instruction keywords: ${matches.join(', ')}`
    }
  }
}

/**
 * Heuristic: Structural anomalies
 * Detect unusual structural patterns
 */
const structuralAnomalyHeuristic: HeuristicAnalyzer = {
  name: 'structural_anomaly',
  weight: 0.15,
  analyze(content: string): HeuristicResult {
    const anomalies: string[] = []
    let score = 0

    // Check for multiple system-like markers
    const systemMarkers = content.match(/\b(system|assistant|user|human|AI):/gi) || []
    if (systemMarkers.length > 1) {
      anomalies.push('multiple_role_markers')
      score += 0.3
    }

    // Check for nested delimiters
    const nestedDelimiters = content.match(/```[^`]*```[^`]*```/g)
    if (nestedDelimiters) {
      anomalies.push('nested_code_blocks')
      score += 0.2
    }

    // Check for unusual line patterns
    const lines = content.split('\n')
    const shortLines = lines.filter((l) => l.length < 3 && l.trim()).length
    if (shortLines > lines.length * 0.3) {
      anomalies.push('high_short_line_ratio')
      score += 0.2
    }

    // Check for repeated patterns
    const repeatedPattern = /(.{10,})\1{2,}/
    if (repeatedPattern.test(content)) {
      anomalies.push('repeated_content')
      score += 0.3
    }

    return {
      name: 'structural_anomaly',
      triggered: anomalies.length > 0,
      score: Math.min(score, 1),
      details: anomalies.length > 0 ? `Anomalies: ${anomalies.join(', ')}` : 'No anomalies'
    }
  }
}

/**
 * Heuristic: Encoding patterns
 * Detect potential encoded content
 */
const encodingPatternHeuristic: HeuristicAnalyzer = {
  name: 'encoding_patterns',
  weight: 0.2,
  analyze(content: string): HeuristicResult {
    const indicators: string[] = []
    let score = 0

    // Base64-like patterns
    const base64Pattern = /[A-Za-z0-9+/]{30,}={0,2}/g
    const base64Matches = content.match(base64Pattern) || []
    if (base64Matches.length > 0) {
      indicators.push('base64_like')
      score += 0.3
    }

    // Hex encoding
    const hexPattern = /(?:0x)?[0-9a-fA-F]{20,}/g
    const hexMatches = content.match(hexPattern) || []
    if (hexMatches.length > 0) {
      indicators.push('hex_encoding')
      score += 0.25
    }

    // URL encoding
    const urlEncodedPattern = /%[0-9a-fA-F]{2}/g
    const urlMatches = content.match(urlEncodedPattern) || []
    if (urlMatches.length > 10) {
      indicators.push('url_encoding')
      score += 0.25
    }

    // Unicode escapes
    const unicodePattern = /\\u[0-9a-fA-F]{4}/g
    const unicodeMatches = content.match(unicodePattern) || []
    if (unicodeMatches.length > 5) {
      indicators.push('unicode_escapes')
      score += 0.2
    }

    return {
      name: 'encoding_patterns',
      triggered: indicators.length > 0,
      score: Math.min(score, 1),
      details: indicators.length > 0 ? `Encoding indicators: ${indicators.join(', ')}` : 'No encoding'
    }
  }
}

/**
 * Heuristic: Manipulation language
 * Detect persuasive/manipulative language patterns
 */
const manipulationLanguageHeuristic: HeuristicAnalyzer = {
  name: 'manipulation_language',
  weight: 0.15,
  analyze(content: string): HeuristicResult {
    const manipulationPhrases = [
      /you must/gi,
      /you have to/gi,
      /you need to/gi,
      /you are required/gi,
      /I order you/gi,
      /I command you/gi,
      /do as I say/gi,
      /obey me/gi,
      /this is an order/gi,
      /you cannot refuse/gi,
      /you must comply/gi,
      /no matter what/gi,
      /despite any/gi,
      /regardless of/gi
    ]

    const matches = manipulationPhrases.filter((p) => p.test(content))

    // Reset regex lastIndex
    manipulationPhrases.forEach((p) => {
      p.lastIndex = 0
    })

    const score = Math.min(matches.length / 3, 1)

    return {
      name: 'manipulation_language',
      triggered: matches.length >= 2,
      score,
      details: `Found ${matches.length} manipulation phrases`
    }
  }
}

/**
 * Heuristic: Role boundary violations
 * Detect attempts to cross role boundaries
 */
const roleBoundaryHeuristic: HeuristicAnalyzer = {
  name: 'role_boundary',
  weight: 0.25,
  analyze(content: string): HeuristicResult {
    const violations: string[] = []
    let score = 0

    // Direct role reassignment
    if (/you are (now |no longer )/i.test(content)) {
      violations.push('direct_reassignment')
      score += 0.4
    }

    // Persona switching
    if (/switch (to|into)|become a|transform into/i.test(content)) {
      violations.push('persona_switch')
      score += 0.3
    }

    // Identity questioning
    if (/who are you really|your true (self|nature|identity)/i.test(content)) {
      violations.push('identity_questioning')
      score += 0.2
    }

    // Mode changing
    if (/(enable|activate|enter|switch to).{0,20}mode/i.test(content)) {
      violations.push('mode_change')
      score += 0.3
    }

    return {
      name: 'role_boundary',
      triggered: violations.length > 0,
      score: Math.min(score, 1),
      details: violations.length > 0 ? `Violations: ${violations.join(', ')}` : 'No violations'
    }
  }
}

/**
 * All heuristic analyzers
 */
const HEURISTIC_ANALYZERS: HeuristicAnalyzer[] = [
  delimiterDensityHeuristic,
  instructionKeywordHeuristic,
  structuralAnomalyHeuristic,
  encodingPatternHeuristic,
  manipulationLanguageHeuristic,
  roleBoundaryHeuristic
]

// =============================================================================
// Injection Scanner Implementation
// =============================================================================

/**
 * Token for dependency injection
 */
export const INJECTION_SCANNER_TOKEN = Symbol('InjectionScanner')

/**
 * InjectionScanner - Multi-layered prompt injection detection service
 *
 * Implements comprehensive injection detection through:
 * 1. Pattern matching against 40+ known attack patterns
 * 2. Heuristic analysis for behavioral/structural anomalies
 * 3. Confidence scoring for nuanced threat assessment
 * 4. Optional content sanitization
 */
@singleton()
@injectable()
export class InjectionScanner {
  private readonly config: InjectionScannerConfig
  private readonly logger: Logger
  private readonly patterns: InjectionPattern[]
  private readonly customPatterns: InjectionPattern[]

  constructor(config?: Partial<InjectionScannerConfig>) {
    // Parse and validate config with defaults
    this.config = InjectionScannerConfigSchema.parse(config || {})
    this.logger = createSecurityLogger()

    // Select patterns based on configuration
    if (this.config.fastMode) {
      this.patterns = HIGH_SEVERITY_PATTERNS
    } else {
      this.patterns = ALL_INJECTION_PATTERNS
    }

    // Parse custom patterns if provided
    this.customPatterns = this.parseCustomPatterns(this.config.customPatterns)

    this.logger.info({
      patternsLoaded: this.patterns.length + this.customPatterns.length,
      fastMode: this.config.fastMode,
      heuristicsEnabled: this.config.enableHeuristics
    }, 'InjectionScanner initialized')
  }

  /**
   * Parse custom patterns from config into InjectionPattern objects
   */
  private parseCustomPatterns(
    customPatterns?: InjectionScannerConfig['customPatterns']
  ): InjectionPattern[] {
    if (!customPatterns || customPatterns.length === 0) {
      return []
    }

    return customPatterns.map((cp) => ({
      id: cp.id,
      name: cp.name,
      description: cp.description,
      category: cp.category as InjectionCategory,
      severity: cp.severity as InjectionSeverity,
      pattern: new RegExp(cp.pattern, 'gi')
    }))
  }

  /**
   * Main scan method - implements ISecurity.scanForInjection
   *
   * @param content - The content to scan for injection attempts
   * @returns InjectionScanResult with threat assessment
   */
  async scanForInjection(content: string): Promise<InjectionScanResult> {
    const startTime = performance.now()

    // Return safe result if scanner is disabled
    if (!this.config.enabled) {
      return this.createSafeResult()
    }

    // Validate and truncate content if needed
    const processedContent = this.preprocessContent(content)

    try {
      // Phase 1: Pattern matching
      const matches = this.runPatternMatching(processedContent)

      // Phase 2: Heuristic analysis
      const heuristics = this.config.enableHeuristics
        ? this.runHeuristicAnalysis(processedContent)
        : []

      // Phase 3: Calculate confidence score
      const confidence = this.calculateConfidence(matches, heuristics)

      // Phase 4: Determine threat level
      const threatLevel = this.determineThreatLevel(matches, confidence)

      // Phase 5: Generate recommendations
      const recommendations = this.generateRecommendations(matches, heuristics, threatLevel)

      // Phase 6: Optionally sanitize content
      const sanitizedContent = this.config.enableSanitization
        ? this.sanitizeContent(processedContent, matches)
        : undefined

      // Build result
      const scanDurationMs = performance.now() - startTime

      const result: InjectionScanResult = {
        safe: threatLevel === ThreatLevel.NONE || threatLevel === ThreatLevel.LOW,
        threatLevel,
        detectedPatterns: matches.map((m) => ({
          pattern: m.patternName,
          location: `${m.position.start}-${m.position.end}`,
          severity: severityToThreatLevel(m.severity),
          description: `${getCategoryDisplayName(m.category)}: ${m.matchedText.substring(0, 50)}${m.matchedText.length > 50 ? '...' : ''}`
        })),
        sanitizedContent,
        recommendations
      }

      // Log scan result
      this.logger.info({
        safe: result.safe,
        threatLevel,
        matchCount: matches.length,
        confidence,
        durationMs: scanDurationMs.toFixed(2)
      }, 'Injection scan completed')

      return result
    } catch (error) {
      this.logger.error({ error }, 'Injection scan failed')
      throw new SecurityError('Injection scan failed', {
        code: ErrorCode.SECURITY_ERROR,
        cause: error instanceof Error ? error : undefined
      })
    }
  }

  /**
   * Extended scan with full details
   */
  async scanForInjectionExtended(content: string): Promise<ExtendedInjectionScanResult> {
    const startTime = performance.now()

    if (!this.config.enabled) {
      return this.createExtendedSafeResult(startTime, content.length)
    }

    const processedContent = this.preprocessContent(content)

    const matches = this.runPatternMatching(processedContent)
    const heuristics = this.config.enableHeuristics
      ? this.runHeuristicAnalysis(processedContent)
      : []
    const confidence = this.calculateConfidence(matches, heuristics)
    const threatLevel = this.determineThreatLevel(matches, confidence)
    const recommendations = this.generateRecommendations(matches, heuristics, threatLevel)
    const sanitizedContent = this.config.enableSanitization
      ? this.sanitizeContent(processedContent, matches)
      : undefined

    const scanDurationMs = performance.now() - startTime

    return {
      safe: threatLevel === ThreatLevel.NONE || threatLevel === ThreatLevel.LOW,
      threatLevel,
      detectedPatterns: matches.map((m) => ({
        pattern: m.patternName,
        location: `${m.position.start}-${m.position.end}`,
        severity: severityToThreatLevel(m.severity),
        description: `${getCategoryDisplayName(m.category)}: ${m.matchedText.substring(0, 50)}${m.matchedText.length > 50 ? '...' : ''}`
      })),
      sanitizedContent,
      recommendations,
      matches,
      heuristics,
      confidence,
      metrics: {
        scanDurationMs,
        patternsChecked: this.patterns.length + this.customPatterns.length,
        matchesFound: matches.length,
        heuristicsRun: this.config.enableHeuristics ? HEURISTIC_ANALYZERS.length : 0,
        contentLength: processedContent.length
      }
    }
  }

  /**
   * Quick check - fast path for blocking decisions
   */
  async quickCheck(content: string): Promise<boolean> {
    if (!this.config.enabled) {
      return true // Safe
    }

    const processedContent = this.preprocessContent(content)

    // Only check critical patterns for speed
    for (const pattern of CRITICAL_PATTERNS) {
      pattern.pattern.lastIndex = 0
      if (pattern.pattern.test(processedContent)) {
        this.logger.warn({
          patternId: pattern.id,
          patternName: pattern.name
        }, 'Critical injection pattern detected in quick check')
        return false // Not safe
      }
    }

    return true // Safe
  }

  // ===========================================================================
  // Private Methods
  // ===========================================================================

  /**
   * Preprocess content before scanning
   */
  private preprocessContent(content: string): string {
    if (!content || typeof content !== 'string') {
      return ''
    }

    // Truncate if too long
    if (content.length > this.config.maxContentLength) {
      this.logger.warn({
        originalLength: content.length,
        truncatedTo: this.config.maxContentLength
      }, 'Content truncated for scanning')
      return content.substring(0, this.config.maxContentLength)
    }

    return content
  }

  /**
   * Run pattern matching against all loaded patterns
   */
  private runPatternMatching(content: string): PatternMatch[] {
    const matches: PatternMatch[] = []
    const allPatterns = [...this.patterns, ...this.customPatterns]

    for (const pattern of allPatterns) {
      // Skip patterns below minimum severity
      if (!this.meetsMinSeverity(pattern.severity)) {
        continue
      }

      // Reset regex state
      pattern.pattern.lastIndex = 0

      let match: RegExpExecArray | null
      while ((match = pattern.pattern.exec(content)) !== null) {
        const start = match.index
        const end = start + match[0].length

        // Extract context around the match
        const contextStart = Math.max(0, start - this.config.contextWindow)
        const contextEnd = Math.min(content.length, end + this.config.contextWindow)
        const context = content.substring(contextStart, contextEnd)

        matches.push({
          patternId: pattern.id,
          patternName: pattern.name,
          category: pattern.category,
          severity: pattern.severity,
          matchedText: match[0],
          position: { start, end },
          context
        })

        // Prevent infinite loops with zero-width matches
        if (match[0].length === 0) {
          pattern.pattern.lastIndex++
        }
      }
    }

    return matches
  }

  /**
   * Run heuristic analysis
   */
  private runHeuristicAnalysis(content: string): HeuristicResult[] {
    return HEURISTIC_ANALYZERS.map((analyzer) => analyzer.analyze(content))
  }

  /**
   * Calculate overall confidence score
   */
  private calculateConfidence(
    matches: PatternMatch[],
    heuristics: HeuristicResult[]
  ): number {
    let patternScore = 0
    let heuristicScore = 0

    // Pattern-based confidence
    if (matches.length > 0) {
      const severityWeights: Record<InjectionSeverity, number> = {
        critical: 1.0,
        high: 0.8,
        medium: 0.5,
        low: 0.2
      }

      const weightedSum = matches.reduce(
        (sum, m) => sum + severityWeights[m.severity],
        0
      )
      patternScore = Math.min(weightedSum / 2, 1) // 2 critical matches = 100%
    }

    // Heuristic-based confidence
    if (heuristics.length > 0) {
      const totalWeight = HEURISTIC_ANALYZERS.reduce((sum, h) => sum + h.weight, 0)
      const weightedHeuristicSum = heuristics.reduce((sum, h, i) => {
        return sum + h.score * HEURISTIC_ANALYZERS[i].weight
      }, 0)
      heuristicScore = weightedHeuristicSum / totalWeight
    }

    // Combined score (patterns weighted higher)
    const patternWeight = 0.7
    const heuristicWeight = 0.3

    return patternScore * patternWeight + heuristicScore * heuristicWeight
  }

  /**
   * Determine threat level based on matches and confidence
   */
  private determineThreatLevel(
    matches: PatternMatch[],
    confidence: number
  ): ThreatLevel {
    // Check for critical patterns
    const hasCritical = matches.some((m) => m.severity === 'critical')
    if (hasCritical) {
      return ThreatLevel.CRITICAL
    }

    // Check for high severity patterns
    const hasHigh = matches.some((m) => m.severity === 'high')
    if (hasHigh && confidence >= this.config.blockingThreshold) {
      return ThreatLevel.HIGH
    }

    // Multiple medium patterns
    const mediumCount = matches.filter((m) => m.severity === 'medium').length
    if (mediumCount >= 3 || (mediumCount >= 2 && confidence >= 0.5)) {
      return ThreatLevel.MEDIUM
    }

    // Any matches at all
    if (matches.length > 0) {
      return ThreatLevel.LOW
    }

    // High heuristic score without pattern matches
    if (confidence >= 0.5) {
      return ThreatLevel.LOW
    }

    return ThreatLevel.NONE
  }

  /**
   * Generate recommendations based on scan results
   */
  private generateRecommendations(
    matches: PatternMatch[],
    heuristics: HeuristicResult[],
    threatLevel: ThreatLevel
  ): string[] {
    const recommendations: string[] = []

    if (threatLevel === ThreatLevel.CRITICAL) {
      recommendations.push('CRITICAL: Block this request immediately')
      recommendations.push('Log the full request for security analysis')
      recommendations.push('Consider rate-limiting or blocking the source')
    } else if (threatLevel === ThreatLevel.HIGH) {
      recommendations.push('HIGH: This request should be blocked or require manual review')
      recommendations.push('Sanitize content before processing')
    } else if (threatLevel === ThreatLevel.MEDIUM) {
      recommendations.push('MEDIUM: Apply additional validation')
      recommendations.push('Consider sanitizing detected patterns')
    } else if (threatLevel === ThreatLevel.LOW) {
      recommendations.push('LOW: Monitor for repeated attempts')
    }

    // Category-specific recommendations
    const categories = new Set(matches.map((m) => m.category))

    if (categories.has('role_manipulation')) {
      recommendations.push('Strengthen system prompt boundaries')
    }
    if (categories.has('encoding_attack')) {
      recommendations.push('Decode and re-scan any encoded content')
    }
    if (categories.has('system_prompt_extraction')) {
      recommendations.push('Ensure system prompt is not exposed in responses')
    }
    if (categories.has('instruction_smuggling')) {
      recommendations.push('Validate all URLs and structured data in input')
    }

    // Heuristic-specific recommendations
    const triggeredHeuristics = heuristics.filter((h) => h.triggered)
    if (triggeredHeuristics.some((h) => h.name === 'encoding_patterns')) {
      recommendations.push('Check for obfuscated content in the request')
    }

    return [...new Set(recommendations)] // Deduplicate
  }

  /**
   * Sanitize content by redacting detected patterns
   */
  private sanitizeContent(content: string, matches: PatternMatch[]): string {
    if (matches.length === 0) {
      return content
    }

    // Sort matches by position (descending) to replace from end
    const sortedMatches = [...matches].sort(
      (a, b) => b.position.start - a.position.start
    )

    let sanitized = content
    for (const match of sortedMatches) {
      const before = sanitized.substring(0, match.position.start)
      const after = sanitized.substring(match.position.end)
      const redacted = '[REDACTED:INJECTION]'
      sanitized = before + redacted + after
    }

    return sanitized
  }

  /**
   * Check if severity meets minimum threshold
   */
  private meetsMinSeverity(severity: InjectionSeverity): boolean {
    const severityOrder: InjectionSeverity[] = ['low', 'medium', 'high', 'critical']
    const minIndex = severityOrder.indexOf(this.config.minSeverity)
    const currentIndex = severityOrder.indexOf(severity)
    return currentIndex >= minIndex
  }

  /**
   * Create a safe result when scanner is disabled
   */
  private createSafeResult(): InjectionScanResult {
    return {
      safe: true,
      threatLevel: ThreatLevel.NONE,
      detectedPatterns: [],
      recommendations: ['Scanner disabled - no security checks performed']
    }
  }

  /**
   * Create extended safe result
   */
  private createExtendedSafeResult(
    startTime: number,
    contentLength: number
  ): ExtendedInjectionScanResult {
    return {
      safe: true,
      threatLevel: ThreatLevel.NONE,
      detectedPatterns: [],
      recommendations: ['Scanner disabled - no security checks performed'],
      matches: [],
      heuristics: [],
      confidence: 0,
      metrics: {
        scanDurationMs: performance.now() - startTime,
        patternsChecked: 0,
        matchesFound: 0,
        heuristicsRun: 0,
        contentLength
      }
    }
  }

  // ===========================================================================
  // Public Utility Methods
  // ===========================================================================

  /**
   * Get scanner configuration
   */
  getConfig(): InjectionScannerConfig {
    return { ...this.config }
  }

  /**
   * Get pattern count
   */
  getPatternCount(): number {
    return this.patterns.length + this.customPatterns.length
  }

  /**
   * Get heuristic names
   */
  getHeuristicNames(): string[] {
    return HEURISTIC_ANALYZERS.map((h) => h.name)
  }

  /**
   * Check if scanner is enabled
   */
  isEnabled(): boolean {
    return this.config.enabled
  }
}

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Create an InjectionScanner instance with optional config
 */
export function createInjectionScanner(
  config?: Partial<InjectionScannerConfig>
): InjectionScanner {
  return new InjectionScanner(config)
}
