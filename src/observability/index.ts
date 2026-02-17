/**
 * Observability Module
 *
 * Provides structured logging, metrics, and tracing capabilities
 * for the Fab_agent framework.
 */

// Logger exports
export {
  // Types
  type LogLevel,
  type LogContext,
  type LoggerConfig,
  type RotationConfig,
  type DurationResult,
  type Logger,

  // DI Tokens
  LOGGER_TOKEN,
  LOGGER_CONFIG_TOKEN,

  // Logger Factory Class
  LoggerFactory,

  // Singleton accessors
  getRootLogger,
  getLoggerFactory,

  // Component-specific logger factories
  createProviderLogger,
  createChannelLogger,
  createToolLogger,
  createAgentLogger,
  createSecurityLogger,
  createRequestLogger,

  // Utility functions
  redact,
  redactObject,
  logDuration,
  logDurationSync,
  logError,

  // DI registration
  registerLogger,
} from './logger.js'
