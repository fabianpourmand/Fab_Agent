/**
 * Email Channel Module
 *
 * Exports the EmailChannel implementation and Email-specific types.
 *
 * @module channels/email
 */

export { EmailChannel } from './email.channel.js'
export {
  EmailChannelOptionsSchema,
  type EmailChannelOptions,
  type EmailSession,
  type RateLimitEntry,
} from './types.js'
