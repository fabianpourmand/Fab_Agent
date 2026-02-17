/**
 * Scheduler Module
 *
 * Exports all scheduler components:
 *   - CronEngine: parse and compute cron expressions
 *   - HeartbeatService: interval-based recurring tasks
 *   - LLMHeartbeatService: LLM-powered proactive tasks
 *   - WebhookHandler: webhook-triggered job invocation
 *   - SchedulerService: full IScheduler implementation
 */

export {
  parseCron,
  nextCronDate,
  isValidCron,
  describeCron,
} from './cron.engine.js'

export type { ParsedCron } from './cron.engine.js'

export {
  HeartbeatService,
  getHeartbeatService,
} from './heartbeat.service.js'

export type {
  HeartbeatHandler,
  HeartbeatConfig,
} from './heartbeat.service.js'

// LLM-Powered Heartbeats
export {
  LLMHeartbeatService,
  getLLMHeartbeatService,
  createLLMHeartbeatService,
  LLMHeartbeatType,
} from './llm-heartbeat.service.js'

export type {
  LLMHeartbeatConfig,
  LLMHeartbeatResult,
} from './llm-heartbeat.service.js'

export {
  WebhookHandler,
  getWebhookHandler,
} from './webhook.handler.js'

export type {
  WebhookJobHandler,
  WebhookRegistration,
} from './webhook.handler.js'

export { SchedulerService } from './scheduler.service.js'
export type { JobHandlerFn } from './scheduler.service.js'
