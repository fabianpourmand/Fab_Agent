import 'reflect-metadata'
import pino, { type Logger as PinoLogger, type LoggerOptions, type DestinationStream } from 'pino'
import { container, singleton, inject, injectable } from 'tsyringe'

// ============================================================================
// Types and Interfaces
// ============================================================================

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogContext {
  component?: string
  requestId?: string
  userId?: string
  agentId?: string
  providerName?: string
  channelName?: string
  toolName?: string
  [key: string]: unknown
}

export interface LoggerConfig {
  level: LogLevel
  prettyPrint: boolean
  redactPaths: string[]
  rotationConfig?: RotationConfig
}

export interface RotationConfig {
  enabled: boolean
  maxFiles?: number
  maxSize?: string // e.g., '10MB', '1GB'
  directory?: string
  filename?: string
}

export interface DurationResult<T> {
  result: T
  durationMs: number
}

// ============================================================================
// Constants
// ============================================================================

const DEFAULT_REDACT_PATHS = [
  'password',
  'apiKey',
  'api_key',
  'apiSecret',
  'api_secret',
  'secret',
  'token',
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'authorization',
  'Authorization',
  'privateKey',
  'private_key',
  'credentials',
  'connectionString',
  'connection_string',
  '*.password',
  '*.apiKey',
  '*.api_key',
  '*.secret',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.privateKey',
  '*.credentials',
  'headers.authorization',
  'headers.Authorization',
  'config.apiKey',
  'config.secret',
  'env.OPENAI_API_KEY',
  'env.ANTHROPIC_API_KEY',
  'env.DATABASE_URL',
]

const SENSITIVE_PATTERNS = [
  /sk-[a-zA-Z0-9]{20,}/g,           // OpenAI API keys
  /sk-ant-[a-zA-Z0-9-]{20,}/g,      // Anthropic API keys
  /ghp_[a-zA-Z0-9]{36}/g,           // GitHub personal access tokens
  /gho_[a-zA-Z0-9]{36}/g,           // GitHub OAuth tokens
  /xox[baprs]-[a-zA-Z0-9-]+/g,      // Slack tokens
  /eyJ[a-zA-Z0-9_-]*\.eyJ[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-]*/g, // JWTs
  /[a-f0-9]{32}/gi,                 // Generic 32-char hex (MD5, etc.)
  /[a-f0-9]{64}/gi,                 // Generic 64-char hex (SHA256)
  /-----BEGIN [A-Z ]+ KEY-----/g,   // Private/public keys
]

// ============================================================================
// Environment Detection
// ============================================================================

function getEnvironment(): 'development' | 'production' | 'test' {
  const env = process.env.NODE_ENV?.toLowerCase()
  if (env === 'production' || env === 'prod') return 'production'
  if (env === 'test') return 'test'
  return 'development'
}

function isProduction(): boolean {
  return getEnvironment() === 'production'
}

// ============================================================================
// Configuration Builder
// ============================================================================

function buildLoggerConfig(): LoggerConfig {
  const env = getEnvironment()

  return {
    level: (process.env.LOG_LEVEL as LogLevel) || (env === 'production' ? 'info' : 'debug'),
    prettyPrint: !isProduction() && process.env.LOG_PRETTY !== 'false',
    redactPaths: DEFAULT_REDACT_PATHS,
    rotationConfig: {
      enabled: process.env.LOG_ROTATION === 'true',
      maxFiles: parseInt(process.env.LOG_MAX_FILES || '5', 10),
      maxSize: process.env.LOG_MAX_SIZE || '10MB',
      directory: process.env.LOG_DIR || './logs',
      filename: process.env.LOG_FILENAME || 'app.log',
    },
  }
}

// ============================================================================
// Pino Transport Configuration
// ============================================================================

function createPinoTransport(config: LoggerConfig): DestinationStream | undefined {
  if (config.prettyPrint) {
    // Dynamic import for pino-pretty in development
    // Using synchronous require for simplicity in initialization
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const pinoPretty = require('pino-pretty')
      return pinoPretty({
        colorize: true,
        translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l',
        ignore: 'pid,hostname',
        messageFormat: '{component} | {msg}',
        errorLikeObjectKeys: ['err', 'error'],
        errorProps: 'stack,cause,code',
      })
    } catch {
      // pino-pretty not available, fall back to default
      return undefined
    }
  }
  return undefined
}

function createPinoOptions(config: LoggerConfig, context?: LogContext): LoggerOptions {
  const options: LoggerOptions = {
    level: config.level,
    redact: {
      paths: config.redactPaths,
      censor: '[REDACTED]',
    },
    formatters: {
      level: (label: string) => ({ level: label }),
      bindings: (bindings) => ({
        pid: bindings.pid,
        host: bindings.hostname,
        env: getEnvironment(),
      }),
    },
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
    base: context ? { ...context } : undefined,
    serializers: {
      err: pino.stdSerializers.err,
      error: pino.stdSerializers.err,
      req: pino.stdSerializers.req,
      res: pino.stdSerializers.res,
    },
  }

  return options
}

// ============================================================================
// Redaction Utilities
// ============================================================================

/**
 * Redacts sensitive data from a string value
 */
export function redact(value: string): string {
  let redacted = value

  for (const pattern of SENSITIVE_PATTERNS) {
    // Reset regex lastIndex for global patterns
    pattern.lastIndex = 0
    redacted = redacted.replace(pattern, '[REDACTED]')
  }

  return redacted
}

/**
 * Deep redacts sensitive data from an object
 */
export function redactObject<T extends Record<string, unknown>>(obj: T): T {
  const sensitiveKeys = new Set([
    'password', 'apiKey', 'api_key', 'secret', 'token',
    'accessToken', 'access_token', 'refreshToken', 'refresh_token',
    'authorization', 'privateKey', 'private_key', 'credentials',
    'connectionString', 'connection_string',
  ])

  function redactRecursive(value: unknown): unknown {
    if (value === null || value === undefined) return value

    if (typeof value === 'string') {
      return redact(value)
    }

    if (Array.isArray(value)) {
      return value.map(redactRecursive)
    }

    if (typeof value === 'object') {
      const result: Record<string, unknown> = {}
      for (const [key, val] of Object.entries(value)) {
        if (sensitiveKeys.has(key.toLowerCase())) {
          result[key] = '[REDACTED]'
        } else {
          result[key] = redactRecursive(val)
        }
      }
      return result
    }

    return value
  }

  return redactRecursive(obj) as T
}

// ============================================================================
// Duration Logging Helpers
// ============================================================================

/**
 * Measures the duration of an async operation
 */
export async function logDuration<T>(
  logger: PinoLogger,
  operation: string,
  fn: () => Promise<T>,
  meta?: Record<string, unknown>
): Promise<DurationResult<T>> {
  const startTime = performance.now()

  try {
    const result = await fn()
    const durationMs = Math.round((performance.now() - startTime) * 100) / 100

    logger.info({
      operation,
      durationMs,
      success: true,
      ...meta,
    }, `${operation} completed in ${durationMs}ms`)

    return { result, durationMs }
  } catch (error) {
    const durationMs = Math.round((performance.now() - startTime) * 100) / 100

    logger.error({
      operation,
      durationMs,
      success: false,
      error: error instanceof Error ? error.message : String(error),
      ...meta,
    }, `${operation} failed after ${durationMs}ms`)

    throw error
  }
}

/**
 * Measures the duration of a sync operation
 */
export function logDurationSync<T>(
  logger: PinoLogger,
  operation: string,
  fn: () => T,
  meta?: Record<string, unknown>
): DurationResult<T> {
  const startTime = performance.now()

  try {
    const result = fn()
    const durationMs = Math.round((performance.now() - startTime) * 100) / 100

    logger.info({
      operation,
      durationMs,
      success: true,
      ...meta,
    }, `${operation} completed in ${durationMs}ms`)

    return { result, durationMs }
  } catch (error) {
    const durationMs = Math.round((performance.now() - startTime) * 100) / 100

    logger.error({
      operation,
      durationMs,
      success: false,
      error: error instanceof Error ? error.message : String(error),
      ...meta,
    }, `${operation} failed after ${durationMs}ms`)

    throw error
  }
}

// ============================================================================
// Error Logging Helper
// ============================================================================

/**
 * Logs an error with structured context
 */
export function logError(
  logger: PinoLogger,
  error: unknown,
  message: string,
  meta?: Record<string, unknown>
): void {
  const errorObj = error instanceof Error ? error : new Error(String(error))

  logger.error({
    err: errorObj,
    errorName: errorObj.name,
    errorMessage: errorObj.message,
    stack: errorObj.stack,
    cause: errorObj.cause,
    ...meta,
  }, message)
}

// ============================================================================
// Logger Factory Class
// ============================================================================

export const LOGGER_TOKEN = Symbol('Logger')
export const LOGGER_CONFIG_TOKEN = Symbol('LoggerConfig')

@singleton()
@injectable()
export class LoggerFactory {
  private readonly rootLogger: PinoLogger
  private readonly config: LoggerConfig
  private readonly childLoggers: Map<string, PinoLogger> = new Map()

  constructor(@inject(LOGGER_CONFIG_TOKEN) config?: LoggerConfig) {
    this.config = config || buildLoggerConfig()

    const transport = createPinoTransport(this.config)
    const options = createPinoOptions(this.config, { component: 'root' })

    this.rootLogger = transport
      ? pino(options, transport)
      : pino(options)
  }

  /**
   * Gets the root logger instance
   */
  getLogger(): PinoLogger {
    return this.rootLogger
  }

  /**
   * Creates a child logger with additional context
   */
  createChild(context: LogContext): PinoLogger {
    const cacheKey = JSON.stringify(context)

    const cached = this.childLoggers.get(cacheKey)
    if (cached) {
      return cached
    }

    const childLogger = this.rootLogger.child(context)
    this.childLoggers.set(cacheKey, childLogger)

    return childLogger
  }

  /**
   * Creates a logger for a specific provider
   */
  createProviderLogger(providerName: string): PinoLogger {
    return this.createChild({
      component: 'provider',
      providerName,
    })
  }

  /**
   * Creates a logger for a specific channel
   */
  createChannelLogger(channelName: string): PinoLogger {
    return this.createChild({
      component: 'channel',
      channelName,
    })
  }

  /**
   * Creates a logger for a specific tool
   */
  createToolLogger(toolName: string): PinoLogger {
    return this.createChild({
      component: 'tool',
      toolName,
    })
  }

  /**
   * Creates a logger for a specific agent
   */
  createAgentLogger(agentId: string): PinoLogger {
    return this.createChild({
      component: 'agent',
      agentId,
    })
  }

  /**
   * Creates a security-focused logger
   */
  createSecurityLogger(): PinoLogger {
    return this.createChild({
      component: 'security',
      securityContext: true,
    })
  }

  /**
   * Creates a logger with request tracking context
   */
  createRequestLogger(requestId: string, userId?: string): PinoLogger {
    return this.createChild({
      component: 'request',
      requestId,
      userId,
    })
  }

  /**
   * Flushes any buffered log entries
   */
  flush(): void {
    this.rootLogger.flush()
  }

  /**
   * Gets the current log level
   */
  getLevel(): LogLevel {
    return this.rootLogger.level as LogLevel
  }

  /**
   * Sets the log level dynamically
   */
  setLevel(level: LogLevel): void {
    this.rootLogger.level = level
    // Update all child loggers
    for (const childLogger of this.childLoggers.values()) {
      childLogger.level = level
    }
  }
}

// ============================================================================
// Singleton Root Logger
// ============================================================================

let rootLoggerInstance: PinoLogger | null = null
let loggerFactoryInstance: LoggerFactory | null = null

/**
 * Gets the singleton root logger instance
 */
export function getRootLogger(): PinoLogger {
  if (!rootLoggerInstance) {
    const factory = getLoggerFactory()
    rootLoggerInstance = factory.getLogger()
  }
  return rootLoggerInstance
}

/**
 * Gets the singleton logger factory instance
 */
export function getLoggerFactory(): LoggerFactory {
  if (!loggerFactoryInstance) {
    // Register with tsyringe container
    const config = buildLoggerConfig()
    container.register(LOGGER_CONFIG_TOKEN, { useValue: config })

    loggerFactoryInstance = container.resolve(LoggerFactory)
    container.register(LOGGER_TOKEN, { useValue: loggerFactoryInstance.getLogger() })
  }
  return loggerFactoryInstance
}

// ============================================================================
// Component-Specific Logger Factory Functions
// ============================================================================

/**
 * Creates a logger for a provider component
 */
export function createProviderLogger(providerName: string): PinoLogger {
  return getLoggerFactory().createProviderLogger(providerName)
}

/**
 * Creates a logger for a channel component
 */
export function createChannelLogger(channelName: string): PinoLogger {
  return getLoggerFactory().createChannelLogger(channelName)
}

/**
 * Creates a logger for a tool component
 */
export function createToolLogger(toolName: string): PinoLogger {
  return getLoggerFactory().createToolLogger(toolName)
}

/**
 * Creates a logger for an agent component
 */
export function createAgentLogger(agentId: string): PinoLogger {
  return getLoggerFactory().createAgentLogger(agentId)
}

/**
 * Creates a security-focused logger
 */
export function createSecurityLogger(): PinoLogger {
  return getLoggerFactory().createSecurityLogger()
}

/**
 * Creates a logger with request tracking context
 */
export function createRequestLogger(requestId: string, userId?: string): PinoLogger {
  return getLoggerFactory().createRequestLogger(requestId, userId)
}

// ============================================================================
// DI Registration Helper
// ============================================================================

/**
 * Registers the logger with tsyringe container for dependency injection
 */
export function registerLogger(customConfig?: Partial<LoggerConfig>): void {
  const config = {
    ...buildLoggerConfig(),
    ...customConfig,
  }

  container.register(LOGGER_CONFIG_TOKEN, { useValue: config })
  container.registerSingleton(LoggerFactory)

  const factory = container.resolve(LoggerFactory)
  container.register(LOGGER_TOKEN, { useValue: factory.getLogger() })

  // Update singleton instances
  loggerFactoryInstance = factory
  rootLoggerInstance = factory.getLogger()
}

// ============================================================================
// Export Types
// ============================================================================

export type { PinoLogger as Logger }
