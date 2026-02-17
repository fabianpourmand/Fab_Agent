/**
 * Session Memory Module
 *
 * Provides session management and context window compaction services
 * for agent conversations.
 *
 * @module memory/session
 */

export {
  // Service
  CompactionService,
  createCompactionService,
  COMPACTION_SERVICE_TOKEN,

  // Types
  type Message,
  type SessionState,
  type CompactionOptions,
  type CapacityOptions,
  type CompactionServiceConfig,
  type MessageGroup,

  // Schemas
  MessageSchema,
  SessionStateSchema,
  CompactionOptionsSchema,
  CapacityOptionsSchema,
  CompactionServiceConfigSchema,
  MessageGroupSchema,
} from './compaction.service.js'
