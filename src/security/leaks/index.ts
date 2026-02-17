/**
 * Secret Leak Detection Module
 *
 * Exports all leak detection patterns, scanner, and utilities.
 */

// Pattern definitions
export {
  // Types and enums
  SecretType,
  SecretSeverity,
  SecretTypeSchema,
  SecretSeveritySchema,

  // Schemas
  SecretPatternSchema,
  SecretMatchSchema,

  // Types
  type SecretPattern,
  type SecretMatch,

  // Pattern collections
  API_KEY_PATTERNS,
  PASSWORD_PATTERNS,
  TOKEN_PATTERNS,
  PRIVATE_KEY_PATTERNS,
  CONNECTION_STRING_PATTERNS,
  GENERIC_SECRET_PATTERNS,
  ALL_SECRET_PATTERNS,

  // Pattern utilities
  getPatternsByType,
  getPatternsBySeverity,
  getEnabledPatterns,
  getPatternById,
  createCustomPattern,
  compareSeverity,
  getHighestSeverity,
  SEVERITY_RANK,
} from './patterns.js'

// Scanner
export {
  // Scanner class
  LeakScanner,

  // Scanner configuration
  LeakScannerConfigSchema,
  type LeakScannerConfig,

  // Scan result
  LeakScanResultSchema,
  type LeakScanResult,

  // Entropy utilities
  calculateEntropy,
  isHighEntropy,
  findHighEntropyStrings,
  type EntropyAnalysisResult,

  // Factory functions
  createLeakScanner,
  createStrictLeakScanner,
  createLenientLeakScanner,
} from './scanner.js'
