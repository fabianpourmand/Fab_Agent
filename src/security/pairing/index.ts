/**
 * Pairing Module
 *
 * Exports the pairing service and related types for user authentication
 * via 6-digit codes.
 */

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
} from './pairing.service.js'
