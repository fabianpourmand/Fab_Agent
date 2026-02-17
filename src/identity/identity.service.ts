/**
 * Identity Service
 *
 * Orchestrates agent identity: loads SOUL.md files, manages profiles,
 * builds system prompts, and handles dynamic behavior rules.
 */

import { SoulLoader, AgentSoul } from './soul.parser.js'
import { ProfileRegistry, ProfileName, AgentProfile } from './profiles.js'

// =============================================================================
// TYPES
// =============================================================================

export interface IdentityConfig {
  /** Profile to use as base (developer, researcher, writer, assistant, analyst) */
  profile?: ProfileName
  /** Directory to search for SOUL.md / IDENTITY.md */
  workspaceDirectory?: string
  /** Explicit SOUL.md file path */
  soulFilePath?: string
  /** Override agent name */
  name?: string
  /** Additional system prompt to append */
  additionalSystemPrompt?: string
  /** Additional behavior rules as plain strings */
  additionalRules?: string[]
}

export interface ResolvedIdentity {
  /** The resolved AgentSoul (merged profile + soul file) */
  soul: AgentSoul
  /** The final system prompt for the LLM */
  systemPrompt: string
  /** The profile used */
  profile: AgentProfile
  /** Whether a SOUL.md/IDENTITY.md file was found */
  hasSoulFile: boolean
}

// =============================================================================
// IDENTITY SERVICE
// =============================================================================

export class IdentityService {
  private loader = new SoulLoader()
  private registry = new ProfileRegistry()
  private cache = new Map<string, ResolvedIdentity>()

  /**
   * Resolve an identity from config, merging profile + soul file
   */
  async resolve(config: IdentityConfig = {}): Promise<ResolvedIdentity> {
    const cacheKey = JSON.stringify(config)
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!
    }

    // 1. Load base profile
    const profileName = config.profile ?? 'assistant'
    const profile = this.registry.get(profileName) ?? this.registry.getDefault()

    // 2. Try to load soul file (workspace SOUL.md overrides profile)
    let soulFile: AgentSoul | null = null
    let hasSoulFile = false

    if (config.soulFilePath) {
      try {
        soulFile = await this.loader.loadFromFile(config.soulFilePath)
        hasSoulFile = true
      } catch {
        // File not found, use profile only
      }
    } else if (config.workspaceDirectory) {
      soulFile = await this.loader.loadFromDirectory(config.workspaceDirectory)
      hasSoulFile = soulFile !== null
    }

    // 3. Merge soul file into profile (soul file takes precedence)
    const mergedSoul = soulFile
      ? this.mergeSouls(profile.soul, soulFile)
      : { ...profile.soul }

    // 4. Apply overrides from config
    if (config.name) {
      mergedSoul.name = config.name
    }

    // 5. Add additional rules from config
    if (config.additionalRules && config.additionalRules.length > 0) {
      const extraRules = config.additionalRules.map((rule, idx) => ({
        id: `custom-${idx + 1}`,
        category: 'custom' as const,
        rule,
        priority: 5,
        enabled: true
      }))
      mergedSoul.behavior = {
        ...mergedSoul.behavior,
        rules: [...mergedSoul.behavior.rules, ...extraRules]
      }
    }

    // 6. Build system prompt
    let systemPrompt = this.loader.toSystemPrompt(mergedSoul)

    if (config.additionalSystemPrompt) {
      systemPrompt = `${systemPrompt}\n\n${config.additionalSystemPrompt}`
    }

    const resolved: ResolvedIdentity = {
      soul: mergedSoul,
      systemPrompt,
      profile,
      hasSoulFile
    }

    this.cache.set(cacheKey, resolved)
    return resolved
  }

  /**
   * Get the profile registry for registering custom profiles
   */
  getRegistry(): ProfileRegistry {
    return this.registry
  }

  /**
   * Get the soul loader for direct file loading
   */
  getLoader(): SoulLoader {
    return this.loader
  }

  /**
   * Build a system prompt from a soul file directly (no caching)
   */
  buildSystemPrompt(soul: AgentSoul): string {
    return this.loader.toSystemPrompt(soul)
  }

  /**
   * List available profile names
   */
  listProfiles(): string[] {
    return this.registry.list().map(p => p.name)
  }

  /**
   * Clear the identity cache
   */
  clearCache(): void {
    this.cache.clear()
    this.loader.clearCache()
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  /**
   * Merge a workspace soul file on top of a profile soul.
   * Soul file values take precedence; rules are combined.
   */
  private mergeSouls(base: AgentSoul, override: AgentSoul): AgentSoul {
    return {
      name: override.name ?? base.name,
      version: override.version ?? base.version,
      description: override.description ?? base.description,
      personality: {
        traits: [
          ...(base.personality?.traits ?? []),
          ...(override.personality?.traits ?? [])
        ],
        communicationStyle:
          override.personality?.communicationStyle ??
          base.personality?.communicationStyle,
        tone: override.personality?.tone ?? base.personality?.tone
      },
      identity: {
        role: override.identity?.role ?? base.identity?.role,
        expertise: [
          ...(base.identity?.expertise ?? []),
          ...(override.identity?.expertise ?? [])
        ],
        languages: override.identity?.languages ?? base.identity?.languages
      },
      behavior: {
        rules: [
          ...base.behavior.rules,
          ...override.behavior.rules
        ],
        systemPrompt: override.behavior.systemPrompt ?? base.behavior.systemPrompt,
        customInstructions: override.behavior.customInstructions ?? base.behavior.customInstructions
      },
      capabilities: {
        allowedTools: override.capabilities?.allowedTools ?? base.capabilities?.allowedTools,
        blockedTools: [
          ...(base.capabilities?.blockedTools ?? []),
          ...(override.capabilities?.blockedTools ?? [])
        ],
        maxTokensPerRequest:
          override.capabilities?.maxTokensPerRequest ??
          base.capabilities?.maxTokensPerRequest,
        allowStreaming: override.capabilities?.allowStreaming ?? base.capabilities?.allowStreaming ?? true
      },
      metadata: {
        author: override.metadata?.author ?? base.metadata?.author,
        createdAt: override.metadata?.createdAt ?? base.metadata?.createdAt,
        tags: [
          ...(base.metadata?.tags ?? []),
          ...(override.metadata?.tags ?? [])
        ]
      }
    }
  }
}
