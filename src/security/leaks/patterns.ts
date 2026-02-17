/**
 * Secret Leak Detection Patterns
 *
 * Comprehensive pattern definitions for detecting secrets, API keys, tokens,
 * passwords, private keys, and connection strings in content.
 *
 * Based on IronClaw security patterns with entropy-based detection.
 */

import { z } from 'zod'

// =============================================================================
// Types and Enums
// =============================================================================

/**
 * Categories of secrets that can be detected
 */
export enum SecretType {
  API_KEY = 'api_key',
  PASSWORD = 'password',
  TOKEN = 'token',
  PRIVATE_KEY = 'private_key',
  CONNECTION_STRING = 'connection_string',
  OTHER = 'other',
}

/**
 * Severity level for detected secrets
 */
export enum SecretSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

// =============================================================================
// Zod Schemas
// =============================================================================

export const SecretTypeSchema = z.nativeEnum(SecretType)
export const SecretSeveritySchema = z.nativeEnum(SecretSeverity)

/**
 * Schema for a secret detection pattern
 */
export const SecretPatternSchema = z.object({
  /** Unique identifier for the pattern */
  id: z.string(),

  /** Human-readable name */
  name: z.string(),

  /** Description of what this pattern detects */
  description: z.string(),

  /** Regular expression pattern for detection */
  pattern: z.instanceof(RegExp),

  /** Type/category of secret */
  type: SecretTypeSchema,

  /** Severity level */
  severity: SecretSeveritySchema,

  /** Redaction mask to use when redacting the secret */
  redactionMask: z.string(),

  /** Minimum entropy threshold (optional, for high-entropy detection) */
  minEntropy: z.number().min(0).max(8).optional(),

  /** Whether this pattern is enabled */
  enabled: z.boolean().default(true),

  /** Keywords that must be present near the pattern for detection */
  contextKeywords: z.array(z.string()).optional(),

  /** Known false positive patterns to exclude */
  falsePositivePatterns: z.array(z.instanceof(RegExp)).optional(),
})

export type SecretPattern = z.infer<typeof SecretPatternSchema>

/**
 * Schema for a detected secret match
 */
export const SecretMatchSchema = z.object({
  /** The pattern ID that matched */
  patternId: z.string(),

  /** The pattern name */
  patternName: z.string(),

  /** Type of secret detected */
  type: SecretTypeSchema,

  /** Severity level */
  severity: SecretSeveritySchema,

  /** The matched value (may be partially redacted) */
  matchedValue: z.string(),

  /** The redacted value for safe display/logging */
  redactedValue: z.string(),

  /** Start position in the original content */
  startIndex: z.number().int().nonnegative(),

  /** End position in the original content */
  endIndex: z.number().int().nonnegative(),

  /** Line number (1-based) */
  line: z.number().int().positive().optional(),

  /** Column number (1-based) */
  column: z.number().int().positive().optional(),

  /** Confidence score (0-1) */
  confidence: z.number().min(0).max(1),

  /** Entropy of the matched value */
  entropy: z.number().min(0).max(8).optional(),
})

export type SecretMatch = z.infer<typeof SecretMatchSchema>

// =============================================================================
// Pattern Definitions
// =============================================================================

/**
 * API Key patterns for various services
 */
export const API_KEY_PATTERNS: SecretPattern[] = [
  {
    id: 'openai-api-key',
    name: 'OpenAI API Key',
    description: 'OpenAI API key starting with sk-',
    pattern: /sk-[a-zA-Z0-9]{20,}[a-zA-Z0-9-_]*/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'sk-...XXXX',
    minEntropy: 3.5,
    enabled: true,
    falsePositivePatterns: [
      /sk-test[a-zA-Z0-9]*/gi,
      /sk-example[a-zA-Z0-9]*/gi,
    ],
  },
  {
    id: 'anthropic-api-key',
    name: 'Anthropic API Key',
    description: 'Anthropic API key starting with sk-ant-',
    pattern: /sk-ant-[a-zA-Z0-9-]{20,}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'sk-ant-...XXXX',
    minEntropy: 3.5,
    enabled: true,
  },
  {
    id: 'github-pat',
    name: 'GitHub Personal Access Token',
    description: 'GitHub personal access token starting with ghp_',
    pattern: /ghp_[a-zA-Z0-9]{36}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'ghp_...XXXX',
    enabled: true,
  },
  {
    id: 'github-oauth',
    name: 'GitHub OAuth Token',
    description: 'GitHub OAuth token starting with gho_',
    pattern: /gho_[a-zA-Z0-9]{36}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'gho_...XXXX',
    enabled: true,
  },
  {
    id: 'github-app',
    name: 'GitHub App Token',
    description: 'GitHub App installation token starting with ghu_ or ghs_',
    pattern: /gh[us]_[a-zA-Z0-9]{36}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'gh*_...XXXX',
    enabled: true,
  },
  {
    id: 'github-refresh',
    name: 'GitHub Refresh Token',
    description: 'GitHub refresh token starting with ghr_',
    pattern: /ghr_[a-zA-Z0-9]{36,}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'ghr_...XXXX',
    enabled: true,
  },
  {
    id: 'aws-access-key',
    name: 'AWS Access Key ID',
    description: 'AWS access key ID starting with AKIA, ABIA, ACCA, or ASIA',
    pattern: /(?:AKIA|ABIA|ACCA|ASIA)[A-Z0-9]{16}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'AKIA...XXXX',
    enabled: true,
  },
  {
    id: 'aws-secret-key',
    name: 'AWS Secret Access Key',
    description: 'AWS secret access key (40 character base64)',
    pattern: /(?<![A-Za-z0-9/+=])[A-Za-z0-9/+=]{40}(?![A-Za-z0-9/+=])/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '...XXXX',
    minEntropy: 4.5,
    enabled: true,
    contextKeywords: ['aws', 'secret', 'access', 'key', 'AWS_SECRET'],
  },
  {
    id: 'stripe-secret-key',
    name: 'Stripe Secret Key',
    description: 'Stripe secret API key starting with sk_live_ or sk_test_',
    pattern: /sk_(live|test)_[a-zA-Z0-9]{24,}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'sk_*_...XXXX',
    enabled: true,
  },
  {
    id: 'stripe-restricted-key',
    name: 'Stripe Restricted Key',
    description: 'Stripe restricted API key starting with rk_live_ or rk_test_',
    pattern: /rk_(live|test)_[a-zA-Z0-9]{24,}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.HIGH,
    redactionMask: 'rk_*_...XXXX',
    enabled: true,
  },
  {
    id: 'stripe-publishable-key',
    name: 'Stripe Publishable Key',
    description: 'Stripe publishable key (lower severity as it is meant to be public)',
    pattern: /pk_(live|test)_[a-zA-Z0-9]{24,}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.LOW,
    redactionMask: 'pk_*_...XXXX',
    enabled: true,
  },
  {
    id: 'google-api-key',
    name: 'Google API Key',
    description: 'Google API key starting with AIza',
    pattern: /AIza[a-zA-Z0-9_-]{35}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.HIGH,
    redactionMask: 'AIza...XXXX',
    enabled: true,
  },
  {
    id: 'slack-token',
    name: 'Slack Token',
    description: 'Slack bot, app, or user token',
    pattern: /xox[baprs]-[a-zA-Z0-9-]{10,}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'xox*-...XXXX',
    enabled: true,
  },
  {
    id: 'slack-webhook',
    name: 'Slack Webhook URL',
    description: 'Slack incoming webhook URL',
    pattern: /https:\/\/hooks\.slack\.com\/services\/T[a-zA-Z0-9_]+\/B[a-zA-Z0-9_]+\/[a-zA-Z0-9_]+/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.MEDIUM,
    redactionMask: 'https://hooks.slack.com/services/...XXXX',
    enabled: true,
  },
  {
    id: 'telegram-bot-token',
    name: 'Telegram Bot Token',
    description: 'Telegram bot API token',
    pattern: /[0-9]{8,10}:[a-zA-Z0-9_-]{35}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: '********:...XXXX',
    enabled: true,
  },
  {
    id: 'discord-token',
    name: 'Discord Token',
    description: 'Discord bot or user token',
    pattern: /[MN][a-zA-Z0-9]{23,}\.[a-zA-Z0-9-_]{6}\.[a-zA-Z0-9-_]{27,}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'M...XXXX',
    enabled: true,
  },
  {
    id: 'discord-webhook',
    name: 'Discord Webhook URL',
    description: 'Discord webhook URL',
    pattern: /https:\/\/discord(?:app)?\.com\/api\/webhooks\/[0-9]+\/[a-zA-Z0-9_-]+/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.MEDIUM,
    redactionMask: 'https://discord.com/api/webhooks/...XXXX',
    enabled: true,
  },
  {
    id: 'twilio-api-key',
    name: 'Twilio API Key',
    description: 'Twilio API key starting with SK',
    pattern: /SK[a-f0-9]{32}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.HIGH,
    redactionMask: 'SK...XXXX',
    enabled: true,
  },
  {
    id: 'sendgrid-api-key',
    name: 'SendGrid API Key',
    description: 'SendGrid API key starting with SG.',
    pattern: /SG\.[a-zA-Z0-9_-]{22,}\.[a-zA-Z0-9_-]{22,}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.HIGH,
    redactionMask: 'SG....XXXX',
    enabled: true,
  },
  {
    id: 'mailgun-api-key',
    name: 'Mailgun API Key',
    description: 'Mailgun API key',
    pattern: /key-[a-f0-9]{32}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.HIGH,
    redactionMask: 'key-...XXXX',
    enabled: true,
  },
  {
    id: 'mailchimp-api-key',
    name: 'Mailchimp API Key',
    description: 'Mailchimp API key',
    pattern: /[a-f0-9]{32}-us[0-9]{1,2}/g,
    type: SecretType.API_KEY,
    severity: SecretSeverity.HIGH,
    redactionMask: '...XXXX-us*',
    enabled: true,
  },
  {
    id: 'heroku-api-key',
    name: 'Heroku API Key',
    description: 'Heroku API key (UUID format)',
    pattern: /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi,
    type: SecretType.API_KEY,
    severity: SecretSeverity.MEDIUM,
    redactionMask: '********-****-****-****-...XXXX',
    minEntropy: 3.0,
    enabled: true,
    contextKeywords: ['heroku', 'api', 'key', 'HEROKU_API_KEY'],
  },
  {
    id: 'npm-token',
    name: 'NPM Token',
    description: 'NPM access token',
    pattern: /npm_[a-zA-Z0-9]{36}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'npm_...XXXX',
    enabled: true,
  },
  {
    id: 'pypi-token',
    name: 'PyPI Token',
    description: 'PyPI API token',
    pattern: /pypi-[a-zA-Z0-9]{100,}/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'pypi-...XXXX',
    enabled: true,
  },
]

/**
 * Password patterns
 */
export const PASSWORD_PATTERNS: SecretPattern[] = [
  {
    id: 'password-assignment',
    name: 'Password Assignment',
    description: 'Password assigned in code or config',
    pattern: /(?:password|passwd|pwd)\s*[:=]\s*['"`]([^'"`\s]{4,})['"`]/gi,
    type: SecretType.PASSWORD,
    severity: SecretSeverity.HIGH,
    redactionMask: '[PASSWORD REDACTED]',
    minEntropy: 2.5,
    enabled: true,
  },
  {
    id: 'password-url',
    name: 'Password in URL',
    description: 'Password embedded in URL',
    pattern: /:\/\/[^:]+:([^@\s]{4,})@/g,
    type: SecretType.PASSWORD,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '://***:***@',
    enabled: true,
  },
  {
    id: 'password-json',
    name: 'Password in JSON',
    description: 'Password field in JSON structure',
    pattern: /"(?:password|passwd|pwd|secret)"\s*:\s*"([^"]{4,})"/gi,
    type: SecretType.PASSWORD,
    severity: SecretSeverity.HIGH,
    redactionMask: '"password": "[REDACTED]"',
    minEntropy: 2.5,
    enabled: true,
  },
]

/**
 * Token patterns (JWT, Bearer, OAuth)
 */
export const TOKEN_PATTERNS: SecretPattern[] = [
  {
    id: 'jwt-token',
    name: 'JWT Token',
    description: 'JSON Web Token',
    pattern: /eyJ[a-zA-Z0-9_-]*\.eyJ[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-]*/g,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'eyJ...XXXX',
    enabled: true,
  },
  {
    id: 'bearer-token',
    name: 'Bearer Token',
    description: 'Bearer authentication token',
    pattern: /Bearer\s+([a-zA-Z0-9_-]{20,})/gi,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'Bearer ...XXXX',
    enabled: true,
  },
  {
    id: 'basic-auth',
    name: 'Basic Auth',
    description: 'Basic authentication credentials',
    pattern: /Basic\s+([a-zA-Z0-9+/=]{20,})/gi,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: 'Basic ...XXXX',
    enabled: true,
  },
  {
    id: 'oauth-token',
    name: 'OAuth Token',
    description: 'OAuth access or refresh token',
    pattern: /(?:access_token|refresh_token)\s*[:=]\s*['"`]([a-zA-Z0-9_-]{20,})['"`]/gi,
    type: SecretType.TOKEN,
    severity: SecretSeverity.HIGH,
    redactionMask: '[OAUTH_TOKEN]',
    enabled: true,
  },
  {
    id: 'session-token',
    name: 'Session Token',
    description: 'Session or CSRF token',
    pattern: /(?:session|csrf|xsrf)[_-]?token\s*[:=]\s*['"`]([a-zA-Z0-9_-]{20,})['"`]/gi,
    type: SecretType.TOKEN,
    severity: SecretSeverity.MEDIUM,
    redactionMask: '[SESSION_TOKEN]',
    enabled: true,
  },
]

/**
 * Private key patterns
 */
export const PRIVATE_KEY_PATTERNS: SecretPattern[] = [
  {
    id: 'rsa-private-key',
    name: 'RSA Private Key',
    description: 'RSA private key in PEM format',
    pattern: /-----BEGIN RSA PRIVATE KEY-----[\s\S]*?-----END RSA PRIVATE KEY-----/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '-----BEGIN RSA PRIVATE KEY-----\n[REDACTED]\n-----END RSA PRIVATE KEY-----',
    enabled: true,
  },
  {
    id: 'openssh-private-key',
    name: 'OpenSSH Private Key',
    description: 'OpenSSH private key',
    pattern: /-----BEGIN OPENSSH PRIVATE KEY-----[\s\S]*?-----END OPENSSH PRIVATE KEY-----/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '-----BEGIN OPENSSH PRIVATE KEY-----\n[REDACTED]\n-----END OPENSSH PRIVATE KEY-----',
    enabled: true,
  },
  {
    id: 'ec-private-key',
    name: 'EC Private Key',
    description: 'Elliptic Curve private key',
    pattern: /-----BEGIN EC PRIVATE KEY-----[\s\S]*?-----END EC PRIVATE KEY-----/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '-----BEGIN EC PRIVATE KEY-----\n[REDACTED]\n-----END EC PRIVATE KEY-----',
    enabled: true,
  },
  {
    id: 'dsa-private-key',
    name: 'DSA Private Key',
    description: 'DSA private key',
    pattern: /-----BEGIN DSA PRIVATE KEY-----[\s\S]*?-----END DSA PRIVATE KEY-----/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '-----BEGIN DSA PRIVATE KEY-----\n[REDACTED]\n-----END DSA PRIVATE KEY-----',
    enabled: true,
  },
  {
    id: 'pgp-private-key',
    name: 'PGP Private Key',
    description: 'PGP/GPG private key block',
    pattern: /-----BEGIN PGP PRIVATE KEY BLOCK-----[\s\S]*?-----END PGP PRIVATE KEY BLOCK-----/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '-----BEGIN PGP PRIVATE KEY BLOCK-----\n[REDACTED]\n-----END PGP PRIVATE KEY BLOCK-----',
    enabled: true,
  },
  {
    id: 'encrypted-private-key',
    name: 'Encrypted Private Key',
    description: 'PKCS#8 encrypted private key',
    pattern: /-----BEGIN ENCRYPTED PRIVATE KEY-----[\s\S]*?-----END ENCRYPTED PRIVATE KEY-----/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.HIGH,
    redactionMask: '-----BEGIN ENCRYPTED PRIVATE KEY-----\n[REDACTED]\n-----END ENCRYPTED PRIVATE KEY-----',
    enabled: true,
  },
  {
    id: 'private-key-generic',
    name: 'Generic Private Key',
    description: 'Generic PKCS#8 private key',
    pattern: /-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '-----BEGIN PRIVATE KEY-----\n[REDACTED]\n-----END PRIVATE KEY-----',
    enabled: true,
  },
]

/**
 * Connection string patterns
 */
export const CONNECTION_STRING_PATTERNS: SecretPattern[] = [
  {
    id: 'mongodb-connection',
    name: 'MongoDB Connection String',
    description: 'MongoDB connection URI with credentials',
    pattern: /mongodb(?:\+srv)?:\/\/[^:]+:[^@]+@[^\s'"]+/gi,
    type: SecretType.CONNECTION_STRING,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'mongodb://***:***@...',
    enabled: true,
  },
  {
    id: 'postgresql-connection',
    name: 'PostgreSQL Connection String',
    description: 'PostgreSQL connection URI with credentials',
    pattern: /postgres(?:ql)?:\/\/[^:]+:[^@]+@[^\s'"]+/gi,
    type: SecretType.CONNECTION_STRING,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'postgresql://***:***@...',
    enabled: true,
  },
  {
    id: 'mysql-connection',
    name: 'MySQL Connection String',
    description: 'MySQL connection URI with credentials',
    pattern: /mysql:\/\/[^:]+:[^@]+@[^\s'"]+/gi,
    type: SecretType.CONNECTION_STRING,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'mysql://***:***@...',
    enabled: true,
  },
  {
    id: 'redis-connection',
    name: 'Redis Connection String',
    description: 'Redis connection URI with credentials',
    pattern: /redis(?:s)?:\/\/(?:[^:]+:)?[^@]+@[^\s'"]+/gi,
    type: SecretType.CONNECTION_STRING,
    severity: SecretSeverity.HIGH,
    redactionMask: 'redis://***:***@...',
    enabled: true,
  },
  {
    id: 'amqp-connection',
    name: 'AMQP Connection String',
    description: 'RabbitMQ/AMQP connection URI with credentials',
    pattern: /amqps?:\/\/[^:]+:[^@]+@[^\s'"]+/gi,
    type: SecretType.CONNECTION_STRING,
    severity: SecretSeverity.HIGH,
    redactionMask: 'amqp://***:***@...',
    enabled: true,
  },
  {
    id: 'sqlserver-connection',
    name: 'SQL Server Connection String',
    description: 'SQL Server connection string with password',
    pattern: /(?:Server|Data Source)=[^;]+;[^;]*(?:Password|Pwd)=[^;]+/gi,
    type: SecretType.CONNECTION_STRING,
    severity: SecretSeverity.CRITICAL,
    redactionMask: 'Server=...;Password=[REDACTED]',
    enabled: true,
  },
]

/**
 * Generic secret patterns (catch-all)
 */
export const GENERIC_SECRET_PATTERNS: SecretPattern[] = [
  {
    id: 'generic-secret',
    name: 'Generic Secret',
    description: 'Generic secret assignment',
    pattern: /(?:secret|api_key|apikey|auth_token|authtoken|access_key|accesskey)\s*[:=]\s*['"`]([^'"`\s]{8,})['"`]/gi,
    type: SecretType.OTHER,
    severity: SecretSeverity.MEDIUM,
    redactionMask: '[SECRET REDACTED]',
    minEntropy: 3.0,
    enabled: true,
  },
  {
    id: 'env-secret',
    name: 'Environment Secret',
    description: 'Secret in environment variable format',
    pattern: /(?:export\s+)?(?:[A-Z_]+(?:SECRET|KEY|TOKEN|PASSWORD|PASSWD|PWD|CREDENTIAL))\s*=\s*['"]?([^'"\s\n]+)['"]?/g,
    type: SecretType.OTHER,
    severity: SecretSeverity.MEDIUM,
    redactionMask: '[ENV_SECRET]',
    minEntropy: 2.5,
    enabled: true,
  },
  {
    id: 'private-key-inline',
    name: 'Inline Private Key',
    description: 'Base64-encoded private key inline',
    pattern: /(?:private_key|privateKey|PRIVATE_KEY)\s*[:=]\s*['"`]([A-Za-z0-9+/=]{100,})['"`]/g,
    type: SecretType.PRIVATE_KEY,
    severity: SecretSeverity.CRITICAL,
    redactionMask: '[PRIVATE_KEY REDACTED]',
    enabled: true,
  },
  {
    id: 'hex-secret',
    name: 'Hex Secret',
    description: 'High-entropy hexadecimal string (potential secret)',
    pattern: /[a-f0-9]{32,64}/gi,
    type: SecretType.OTHER,
    severity: SecretSeverity.LOW,
    redactionMask: '[HEX REDACTED]',
    minEntropy: 3.5,
    enabled: true,
    contextKeywords: ['secret', 'key', 'token', 'hash', 'signature', 'auth'],
  },
]

// =============================================================================
// All Patterns Combined
// =============================================================================

/**
 * All secret detection patterns combined
 */
export const ALL_SECRET_PATTERNS: SecretPattern[] = [
  ...API_KEY_PATTERNS,
  ...PASSWORD_PATTERNS,
  ...TOKEN_PATTERNS,
  ...PRIVATE_KEY_PATTERNS,
  ...CONNECTION_STRING_PATTERNS,
  ...GENERIC_SECRET_PATTERNS,
]

/**
 * Get patterns by type
 */
export function getPatternsByType(type: SecretType): SecretPattern[] {
  return ALL_SECRET_PATTERNS.filter((p) => p.type === type && p.enabled)
}

/**
 * Get patterns by severity
 */
export function getPatternsBySeverity(severity: SecretSeverity): SecretPattern[] {
  return ALL_SECRET_PATTERNS.filter((p) => p.severity === severity && p.enabled)
}

/**
 * Get enabled patterns only
 */
export function getEnabledPatterns(): SecretPattern[] {
  return ALL_SECRET_PATTERNS.filter((p) => p.enabled)
}

/**
 * Get pattern by ID
 */
export function getPatternById(id: string): SecretPattern | undefined {
  return ALL_SECRET_PATTERNS.find((p) => p.id === id)
}

// =============================================================================
// Pattern Utilities
// =============================================================================

/**
 * Creates a custom pattern
 */
export function createCustomPattern(
  config: Omit<SecretPattern, 'enabled'> & { enabled?: boolean }
): SecretPattern {
  return SecretPatternSchema.parse({
    ...config,
    enabled: config.enabled ?? true,
  })
}

/**
 * Severity ranking for comparison
 */
export const SEVERITY_RANK: Record<SecretSeverity, number> = {
  [SecretSeverity.LOW]: 1,
  [SecretSeverity.MEDIUM]: 2,
  [SecretSeverity.HIGH]: 3,
  [SecretSeverity.CRITICAL]: 4,
}

/**
 * Compare severities (returns positive if a > b)
 */
export function compareSeverity(a: SecretSeverity, b: SecretSeverity): number {
  return SEVERITY_RANK[a] - SEVERITY_RANK[b]
}

/**
 * Get the highest severity from a list of matches
 */
export function getHighestSeverity(matches: SecretMatch[]): SecretSeverity {
  if (matches.length === 0) {
    return SecretSeverity.LOW
  }

  return matches.reduce<SecretSeverity>((highest, match) => {
    return compareSeverity(match.severity, highest) > 0 ? match.severity : highest
  }, SecretSeverity.LOW)
}
