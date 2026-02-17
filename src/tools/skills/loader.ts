import { promises as fs } from 'fs'
import path from 'path'
import yaml from 'js-yaml'
import { getToolRegistry } from '../base/tool-registry.js'
import { createToolLogger } from '../../observability/logger.js'
import { SkillManifestSchema } from './manifest.js'
import { SkillTool } from './skill-tool.js'

// ============================================================================
// SkillLoader Options
// ============================================================================

export interface SkillLoaderOptions {
  /** Absolute path to the directory that contains skill sub-directories. */
  skillsDir: string
  /**
   * When true, each loaded skill is automatically registered with the global
   * ToolRegistry singleton.  Defaults to false.
   */
  autoRegister?: boolean
}

// ============================================================================
// SkillLoader
// ============================================================================

/**
 * Discovers and loads skills from a directory tree.
 *
 * Each skill is expected to live in its own sub-directory containing a
 * manifest file (manifest.yaml / manifest.yml / manifest.json /
 * skill.yaml / skill.json).
 */
export class SkillLoader {
  private readonly skillsDir: string
  private readonly autoRegister: boolean
  private readonly loadedSkills = new Map<string, SkillTool>()
  private readonly logger = createToolLogger('skill-loader')

  constructor(options: SkillLoaderOptions) {
    this.skillsDir = options.skillsDir
    this.autoRegister = options.autoRegister ?? false
  }

  // --------------------------------------------------------------------------
  // Public API
  // --------------------------------------------------------------------------

  /**
   * Load a single skill from a directory path.
   *
   * @param skillPath - Absolute path to the skill directory.
   * @returns The loaded SkillTool instance.
   */
  async loadSkill(skillPath: string): Promise<SkillTool> {
    const manifestPath = await this.findManifest(skillPath)

    const raw = await this.readManifest(manifestPath)
    const manifest = SkillManifestSchema.parse(raw)

    const skill = new SkillTool(manifest, skillPath)
    this.loadedSkills.set(manifest.name, skill)

    this.logger.info(
      { skill: manifest.name, version: manifest.version, path: skillPath },
      'Skill loaded'
    )

    if (this.autoRegister) {
      getToolRegistry().register(skill)
      this.logger.debug({ skill: manifest.name }, 'Skill auto-registered')
    }

    return skill
  }

  /**
   * Scan `skillsDir` for skill sub-directories and load each one.
   * Errors for individual skills are logged but do not abort the overall load.
   *
   * @returns All successfully loaded SkillTool instances.
   */
  async loadAllSkills(): Promise<SkillTool[]> {
    let entries: string[]

    try {
      const dirents = await fs.readdir(this.skillsDir, { withFileTypes: true })
      entries = dirents
        .filter((d) => d.isDirectory())
        .map((d) => path.join(this.skillsDir, d.name))
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err)
      this.logger.error(
        { skillsDir: this.skillsDir, error: cause },
        'Failed to read skills directory'
      )
      return []
    }

    const results: SkillTool[] = []

    for (const entry of entries) {
      try {
        const skill = await this.loadSkill(entry)
        results.push(skill)
      } catch (err) {
        const cause = err instanceof Error ? err.message : String(err)
        this.logger.warn(
          { path: entry, error: cause },
          'Failed to load skill, skipping'
        )
      }
    }

    this.logger.info(
      { loaded: results.length, total: entries.length },
      'Finished loading skills'
    )

    return results
  }

  /**
   * Return the SkillTool registered under `name`, or undefined if not loaded.
   */
  getLoadedSkill(name: string): SkillTool | undefined {
    return this.loadedSkills.get(name)
  }

  /**
   * Return all currently loaded SkillTool instances.
   */
  getAllLoadedSkills(): SkillTool[] {
    return Array.from(this.loadedSkills.values())
  }

  // --------------------------------------------------------------------------
  // Private helpers
  // --------------------------------------------------------------------------

  private async findManifest(skillPath: string): Promise<string> {
    const candidates = [
      'manifest.yaml',
      'manifest.yml',
      'manifest.json',
      'skill.yaml',
      'skill.json',
    ]

    for (const candidate of candidates) {
      const full = path.join(skillPath, candidate)
      try {
        await fs.access(full)
        return full
      } catch {
        // File not found, try next candidate
      }
    }

    throw new Error(
      `No manifest file found in '${skillPath}'. ` +
        `Expected one of: ${candidates.join(', ')}`
    )
  }

  private async readManifest(manifestPath: string): Promise<unknown> {
    const content = await fs.readFile(manifestPath, 'utf-8')

    if (manifestPath.endsWith('.json')) {
      return JSON.parse(content) as unknown
    }

    // YAML (covers .yaml and .yml)
    return yaml.load(content)
  }
}
