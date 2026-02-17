/**
 * Slack Channel Module
 *
 * Exports the SlackChannel implementation and Slack-specific types.
 *
 * @module channels/slack
 */

export { SlackChannel } from './slack.channel.js'
export {
  SlackChannelOptionsSchema,
  type SlackChannelOptions,
  type SlackSession,
  type RateLimitEntry,
} from './types.js'
