/**
 * Prompt Injection Defense Module
 *
 * Comprehensive prompt injection detection and prevention system.
 *
 * @module security/injection
 */

// Pattern definitions and types
export {
  // Types
  type InjectionSeverity,
  type InjectionCategory,
  type InjectionPattern,
  type PatternMatch,

  // Schemas
  InjectionSeveritySchema,
  InjectionCategorySchema,
  InjectionPatternSchema,
  PatternMatchSchema,

  // Pattern collections
  ALL_INJECTION_PATTERNS,
  HIGH_SEVERITY_PATTERNS,
  CRITICAL_PATTERNS,
  INJECTION_PATTERNS_BY_CATEGORY,

  // Utility functions
  severityToThreatLevel,
  getPatternsByCategory,
  getPatternsBySeverity,
  getPatternById,
  getCategoryDisplayName,
  getPatternStatistics
} from './patterns.js'

// Scanner implementation
export {
  // Classes
  InjectionScanner,

  // Types
  type InjectionScannerConfig,
  type HeuristicResult,
  type ScanMetrics,
  type ExtendedInjectionScanResult,

  // Schemas
  InjectionScannerConfigSchema,
  HeuristicResultSchema,
  ScanMetricsSchema,
  ExtendedInjectionScanResultSchema,

  // Tokens
  INJECTION_SCANNER_TOKEN,

  // Factory
  createInjectionScanner
} from './scanner.js'
