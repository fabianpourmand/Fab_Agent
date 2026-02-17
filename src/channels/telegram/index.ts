/**
 * Telegram Channel Module
 *
 * Exports the TelegramChannel implementation and Telegram-specific types.
 *
 * @module channels/telegram
 */

export { TelegramChannel } from './telegram.channel.js'
export {
  TelegramChannelOptionsSchema,
  type TelegramChannelOptions,
  type TelegramSession,
  type PairingState,
  type RateLimitEntry,
} from './types.js'
