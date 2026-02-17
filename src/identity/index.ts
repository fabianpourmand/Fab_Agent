/**
 * Identity Module
 *
 * Exports all identity-related classes and types.
 */

export { SoulParser, SoulLoader } from './soul.parser.js'
export type { AgentSoul, BehaviorRule } from './soul.parser.js'

export { ProfileRegistry, BUILT_IN_PROFILES } from './profiles.js'
export type { AgentProfile, ProfileName } from './profiles.js'

export { IdentityService } from './identity.service.js'
export type { IdentityConfig, ResolvedIdentity } from './identity.service.js'
