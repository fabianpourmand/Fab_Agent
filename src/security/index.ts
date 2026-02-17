/**
 * Security Module
 *
 * Comprehensive security layer for the Fab Agent system.
 * Provides injection detection, secret leak scanning, user pairing,
 * vault encryption, command blocklisting, and action approvals.
 *
 * @module security
 */

// =============================================================================
// Main Security Service
// =============================================================================

export {
  SecurityService,
  SECURITY_SERVICE_TOKEN,
  createSecurityService,
  type ContentScanResult,
  type SecurityServiceOptions,
} from './security.service.js'

// =============================================================================
// Injection Scanner
// =============================================================================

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
  createInjectionScanner,

  // Pattern types and utilities
  type InjectionSeverity,
  type InjectionCategory,
  type InjectionPattern,
  type PatternMatch,
  InjectionSeveritySchema,
  InjectionCategorySchema,
  InjectionPatternSchema,
  PatternMatchSchema,
  ALL_INJECTION_PATTERNS,
  HIGH_SEVERITY_PATTERNS,
  CRITICAL_PATTERNS,
  INJECTION_PATTERNS_BY_CATEGORY,
  severityToThreatLevel,
  getPatternsByCategory,
  getPatternsBySeverity,
  getPatternById,
  getCategoryDisplayName,
  getPatternStatistics,
} from './injection/index.js'

// =============================================================================
// Leak Scanner
// =============================================================================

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

  // Types and enums
  SecretType,
  SecretSeverity,
  SecretTypeSchema,
  SecretSeveritySchema,

  // Pattern schemas
  SecretPatternSchema,
  SecretMatchSchema,

  // Pattern types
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
  getPatternsBySeverity as getLeakPatternsBySeverity,
  getEnabledPatterns,
  getPatternById as getLeakPatternById,
  createCustomPattern,
  compareSeverity,
  getHighestSeverity,
  SEVERITY_RANK,
} from './leaks/index.js'

// =============================================================================
// Pairing Service
// =============================================================================

export {
  PairingService,
  createPairingService,
  PairingEventTypes,

  // Event schemas
  UserPairedEventSchema,
  UserUnpairedEventSchema,
  PairingCodeGeneratedEventSchema,
  PairingValidationFailedEventSchema,

  // Event types
  type UserPairedEvent,
  type UserUnpairedEvent,
  type PairingCodeGeneratedEvent,
  type PairingValidationFailedEvent,
} from './pairing/index.js'

// =============================================================================
// Vault Service
// =============================================================================

export {
  VaultService,
  type StoredSecret,
} from './vault/index.js'

// =============================================================================
// Blocklist Service
// =============================================================================

export {
  BlocklistService,
  BLOCKLIST_SERVICE_TOKEN,
  createBlocklistService,

  // Enums
  BlocklistCategory,

  // Types
  type BlockedPattern,
  type BlockCheckResult,
  type AddPatternInput,

  // Schemas
  BlocklistCategorySchema,
  BlockedPatternSchema,
  BlockCheckResultSchema,
  AddPatternInputSchema,
} from './blocklist/blocklist.service.js'

// =============================================================================
// Approval Service
// =============================================================================

export {
  ApprovalService,
  createApprovalService,

  // Enums
  UserApprovalLevel,
  ActionType,
  RiskLevel,

  // Types
  type ApprovalRequest,
  type UserLevelConfig,
  type ApprovalServiceConfig,

  // Schemas
  UserApprovalLevelSchema,
  ActionTypeSchema,
  RiskLevelSchema,
  ApprovalRequestSchema,
  UserLevelConfigSchema,
  ApprovalServiceConfigSchema,
} from './approval/approval.service.js'
