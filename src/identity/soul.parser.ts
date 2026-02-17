/**
 * SOUL.md / IDENTITY.md Parser
 *
 * Parses workspace identity files following the PicoClaw SOUL.md pattern.
 * These markdown files define agent personality, behavior rules, and constraints.
 */

import { readFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

// =============================================================================
// SCHEMAS
// =============================================================================

export const BehaviorRuleSchema = z.object({
  id: z.string(),
  category: z.enum(['tone', 'ethics', 'capability', 'constraint', 'preference', 'custom']),
  rule: z.string(),
  priority: z.number().int().min(0).max(10).default(5),
  enabled: z.boolean().default(true)
})

export type BehaviorRule = z.infer<typeof BehaviorRuleSchema>

export const AgentSoulSchema = z.object({
  name: z.string(),
  version: z.string().default('1.0.0'),
  description: z.string().optional(),
  personality: z.object({
    traits: z.array(z.string()),
    communicationStyle: z.string().optional(),
    tone: z.string().optional()
  }).optional(),
  identity: z.object({
    role: z.string().optional(),
    expertise: z.array(z.string()).optional(),
    languages: z.array(z.string()).optional()
  }).optional(),
  behavior: z.object({
    rules: z.array(BehaviorRuleSchema),
    systemPrompt: z.string().optional(),
    customInstructions: z.string().optional()
  }),
  capabilities: z.object({
    allowedTools: z.array(z.string()).optional(),
    blockedTools: z.array(z.string()).optional(),
    maxTokensPerRequest: z.number().int().positive().optional(),
    allowStreaming: z.boolean().default(true)
  }).optional(),
  metadata: z.object({
    author: z.string().optional(),
    createdAt: z.string().optional(),
    tags: z.array(z.string()).optional()
  }).optional()
})

export type AgentSoul = z.infer<typeof AgentSoulSchema>

// =============================================================================
// SECTION PARSERS
// =============================================================================

interface ParsedSection {
  title: string
  level: number
  content: string
  subsections: ParsedSection[]
}

function parseMarkdownSections(markdown: string): ParsedSection[] {
  const lines = markdown.split('\n')
  const sections: ParsedSection[] = []
  const stack: ParsedSection[] = []

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const title = headingMatch[2].trim()
      const section: ParsedSection = { title, level, content: '', subsections: [] }

      while (stack.length > 0 && stack[stack.length - 1].level >= level) {
        stack.pop()
      }

      if (stack.length === 0) {
        sections.push(section)
      } else {
        stack[stack.length - 1].subsections.push(section)
      }

      stack.push(section)
    } else if (stack.length > 0) {
      stack[stack.length - 1].content += line + '\n'
    }
  }

  return sections
}

function extractListItems(content: string): string[] {
  return content
    .split('\n')
    .filter(line => /^[-*+]\s+/.test(line.trim()) || /^\d+\.\s+/.test(line.trim()))
    .map(line => line.replace(/^[-*+\d.]+\s+/, '').trim())
    .filter(Boolean)
}

function findSection(sections: ParsedSection[], titlePattern: RegExp): ParsedSection | undefined {
  for (const section of sections) {
    if (titlePattern.test(section.title.toLowerCase())) return section
    const found = findSection(section.subsections, titlePattern)
    if (found) return found
  }
  return undefined
}

function extractFrontmatter(markdown: string): Record<string, string> {
  const frontmatterMatch = markdown.match(/^---\n([\s\S]*?)\n---/)
  if (!frontmatterMatch) return {}

  const result: Record<string, string> = {}
  const lines = frontmatterMatch[1].split('\n')
  for (const line of lines) {
    const colonIdx = line.indexOf(':')
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim()
      const value = line.slice(colonIdx + 1).trim().replace(/^["']|["']$/g, '')
      result[key] = value
    }
  }
  return result
}

// =============================================================================
// SOUL PARSER
// =============================================================================

export class SoulParser {
  /**
   * Parse a SOUL.md or IDENTITY.md file into a structured AgentSoul object
   */
  parse(markdown: string, filename = 'SOUL.md'): AgentSoul {
    const frontmatter = extractFrontmatter(markdown)

    // Strip frontmatter for section parsing
    const bodyMarkdown = markdown.replace(/^---[\s\S]*?---\n/, '')
    const sections = parseMarkdownSections(bodyMarkdown)

    // Extract name - from frontmatter, first H1, or filename
    const name =
      frontmatter['name'] ??
      sections.find(s => s.level === 1)?.title ??
      filename.replace(/\.(md|txt)$/i, '')

    // Extract description
    const descSection = findSection(sections, /description|about|overview/)
    const description =
      frontmatter['description'] ??
      descSection?.content.trim().split('\n')[0] ??
      undefined

    // Extract personality traits
    const personalitySection = findSection(sections, /personality|character|traits/)
    const traits = personalitySection ? extractListItems(personalitySection.content) : []
    const toneSection = findSection(sections, /tone|style|communication/)
    const tone = toneSection?.content.trim().split('\n')[0] ?? frontmatter['tone']

    // Extract identity / role
    const roleSection = findSection(sections, /role|identity|expertise/)
    const role = roleSection?.content.trim().split('\n')[0] ?? frontmatter['role']
    const expertiseSection = findSection(sections, /expertise|skills|specialties/)
    const expertise = expertiseSection ? extractListItems(expertiseSection.content) : []

    // Extract behavior rules
    const behaviorSection = findSection(sections, /behavior|rules|guidelines|constraints/)
    const behaviorItems = behaviorSection ? extractListItems(behaviorSection.content) : []
    const rules: BehaviorRule[] = behaviorItems.map((rule, idx) => ({
      id: `rule-${idx + 1}`,
      category: inferRuleCategory(rule),
      rule,
      priority: 5,
      enabled: true
    }))

    // Extract ethics/constraints as high-priority rules
    const ethicsSection = findSection(sections, /ethics|values|constraints|never|always/)
    if (ethicsSection) {
      const ethicsItems = extractListItems(ethicsSection.content)
      ethicsItems.forEach((rule, idx) => {
        rules.push({
          id: `ethics-${idx + 1}`,
          category: 'ethics',
          rule,
          priority: 9,
          enabled: true
        })
      })
    }

    // Extract system prompt if present
    const systemSection = findSection(sections, /system prompt|system_prompt|instruction/)
    const systemPrompt = systemSection?.content.trim() ?? undefined

    // Extract custom instructions
    const customSection = findSection(sections, /custom|additional|notes/)
    const customInstructions = customSection?.content.trim() ?? undefined

    // Extract capabilities
    const capSection = findSection(sections, /capabilities|tools|allowed|blocked/)
    const allowedTools = capSection
      ? extractListItems(capSection.content).filter(i => !i.toLowerCase().startsWith('not') && !i.toLowerCase().startsWith('block'))
      : undefined
    const blockedTools = capSection
      ? extractListItems(capSection.content).filter(i => i.toLowerCase().startsWith('not') || i.toLowerCase().startsWith('block'))
      : undefined

    const soul: AgentSoul = {
      name,
      version: frontmatter['version'] ?? '1.0.0',
      description,
      personality: {
        traits,
        communicationStyle: frontmatter['communication_style'],
        tone
      },
      identity: {
        role,
        expertise: expertise.length > 0 ? expertise : undefined,
        languages: frontmatter['languages'] ? frontmatter['languages'].split(',').map(l => l.trim()) : undefined
      },
      behavior: {
        rules,
        systemPrompt,
        customInstructions
      },
      capabilities: {
        allowedTools: allowedTools && allowedTools.length > 0 ? allowedTools : undefined,
        blockedTools: blockedTools && blockedTools.length > 0 ? blockedTools : undefined,
        allowStreaming: true
      },
      metadata: {
        author: frontmatter['author'],
        createdAt: frontmatter['created_at'] ?? frontmatter['createdAt'],
        tags: frontmatter['tags'] ? frontmatter['tags'].split(',').map(t => t.trim()) : undefined
      }
    }

    return AgentSoulSchema.parse(soul)
  }

  /**
   * Generate a system prompt from an AgentSoul
   */
  toSystemPrompt(soul: AgentSoul): string {
    const parts: string[] = []

    // Base identity
    parts.push(`You are ${soul.name}.`)

    if (soul.description) {
      parts.push(soul.description)
    }

    if (soul.identity?.role) {
      parts.push(`Your role: ${soul.identity.role}`)
    }

    // Personality
    if (soul.personality?.traits && soul.personality.traits.length > 0) {
      parts.push(`\nPersonality traits:\n${soul.personality.traits.map(t => `- ${t}`).join('\n')}`)
    }

    if (soul.personality?.tone) {
      parts.push(`\nCommunication style: ${soul.personality.tone}`)
    }

    // Expertise
    if (soul.identity?.expertise && soul.identity.expertise.length > 0) {
      parts.push(`\nAreas of expertise:\n${soul.identity.expertise.map(e => `- ${e}`).join('\n')}`)
    }

    // Custom system prompt from file
    if (soul.behavior.systemPrompt) {
      parts.push(`\n${soul.behavior.systemPrompt}`)
    }

    // Behavior rules (sorted by priority)
    const activeRules = soul.behavior.rules
      .filter(r => r.enabled)
      .sort((a, b) => b.priority - a.priority)

    if (activeRules.length > 0) {
      parts.push(`\nBehavior rules:\n${activeRules.map(r => `- ${r.rule}`).join('\n')}`)
    }

    // Custom instructions
    if (soul.behavior.customInstructions) {
      parts.push(`\n${soul.behavior.customInstructions}`)
    }

    return parts.join('\n')
  }
}

// =============================================================================
// SOUL LOADER
// =============================================================================

const SOUL_FILENAMES = ['SOUL.md', 'IDENTITY.md', 'AGENT.md', 'soul.md', 'identity.md']

export class SoulLoader {
  private parser = new SoulParser()
  private cache = new Map<string, AgentSoul>()

  /**
   * Load a soul from a directory by searching for known filenames
   */
  async loadFromDirectory(directory: string): Promise<AgentSoul | null> {
    if (this.cache.has(directory)) {
      return this.cache.get(directory)!
    }

    for (const filename of SOUL_FILENAMES) {
      const filepath = join(directory, filename)
      try {
        await access(filepath)
        const content = await readFile(filepath, 'utf-8')
        const soul = this.parser.parse(content, filename)
        this.cache.set(directory, soul)
        return soul
      } catch {
        // File doesn't exist, try next
      }
    }

    return null
  }

  /**
   * Load a soul from a specific file path
   */
  async loadFromFile(filepath: string): Promise<AgentSoul> {
    const content = await readFile(filepath, 'utf-8')
    const filename = filepath.split('/').pop() ?? 'SOUL.md'
    const soul = this.parser.parse(content, filename)
    this.cache.set(filepath, soul)
    return soul
  }

  /**
   * Load a soul from markdown content directly
   */
  parseContent(markdown: string, filename?: string): AgentSoul {
    return this.parser.parse(markdown, filename)
  }

  /**
   * Convert a loaded soul to a system prompt string
   */
  toSystemPrompt(soul: AgentSoul): string {
    return this.parser.toSystemPrompt(soul)
  }

  /**
   * Clear the soul cache
   */
  clearCache(): void {
    this.cache.clear()
  }
}

// =============================================================================
// HELPERS
// =============================================================================

function inferRuleCategory(rule: string): BehaviorRule['category'] {
  const lower = rule.toLowerCase()
  if (/never|don't|do not|avoid|refuse|forbidden/.test(lower)) return 'ethics'
  if (/always|must|required|ensure/.test(lower)) return 'constraint'
  if (/tone|speak|communicate|respond|reply|write/.test(lower)) return 'tone'
  if (/prefer|like|enjoy|focus|specialize/.test(lower)) return 'preference'
  if (/can|able|capable|support|use/.test(lower)) return 'capability'
  return 'custom'
}
