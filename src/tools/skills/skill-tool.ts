import path from 'path'
import { BaseTool } from '../base/base-tool.js'
import {
  type ExecutionContext,
  type ToolSchema,
  ApprovalLevel,
} from '../../core/interfaces/index.js'
import { createToolLogger } from '../../observability/logger.js'
import { type SkillManifest, type SkillParameter } from './manifest.js'

// ============================================================================
// SkillTool
// ============================================================================

/**
 * Wraps a dynamically loaded skill as an ITool.
 * The skill manifest drives the name, description, approval level, tags, and schema.
 */
export class SkillTool extends BaseTool {
  readonly name: string
  readonly description: string
  readonly approvalLevel: ApprovalLevel
  readonly tags: string[]
  readonly schema: ToolSchema

  private readonly manifest: SkillManifest
  private readonly skillDir: string

  constructor(manifest: SkillManifest, skillDir: string) {
    super()
    this.manifest = manifest
    this.skillDir = skillDir

    this.name = manifest.name
    this.description = manifest.description
    this.approvalLevel = manifest.approvalLevel
    this.tags = [...manifest.tags, 'skill']
    this.schema = buildSchema(manifest)
  }

  protected async executeInternal(
    params: Record<string, unknown>,
    _context: ExecutionContext
  ): Promise<unknown> {
    const logger = createToolLogger(this.name)

    // Determine which action to run
    const action =
      this.manifest.actions.length === 1
        ? this.manifest.actions[0]
        : this.manifest.actions.find((a) => a.name === params['action'])

    if (!action) {
      const available = this.manifest.actions.map((a) => a.name).join(', ')
      throw new Error(
        `Unknown action '${String(params['action'])}' for skill '${this.name}'. Available: ${available}`
      )
    }

    const entrypointPath = path.join(this.skillDir, this.manifest.entrypoint)

    logger.debug(
      { skill: this.name, action: action.name, entrypoint: entrypointPath },
      'Loading skill entrypoint'
    )

    // Dynamically import the skill entrypoint
    let module: Record<string, unknown>
    try {
      module = (await import(entrypointPath)) as Record<string, unknown>
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err)
      throw new Error(
        `Failed to load skill '${this.name}' from '${entrypointPath}': ${cause}`
      )
    }

    const fn = module[action.name]

    if (typeof fn !== 'function') {
      throw new Error(
        `Skill '${this.name}' entrypoint does not export a function named '${action.name}'`
      )
    }

    return (fn as (params: Record<string, unknown>) => Promise<unknown>)(params)
  }
}

// ============================================================================
// Schema Builder
// ============================================================================

/**
 * Build a ToolSchema (JSON Schema object) from a SkillManifest.
 *
 * - Single action: use that action's parameters directly.
 * - Multiple actions: add a required `action` enum field in addition to the
 *   union of all parameter definitions across all actions.
 */
function buildSchema(manifest: SkillManifest): ToolSchema {
  const properties: ToolSchema['properties'] = {}
  const required: string[] = []

  if (manifest.actions.length > 1) {
    // Add an `action` discriminator field
    properties['action'] = {
      type: 'string',
      description: 'The action to execute',
      enum: manifest.actions.map((a) => a.name),
    }
    required.push('action')

    // Collect all parameters from all actions
    for (const action of manifest.actions) {
      for (const param of action.parameters) {
        if (!(param.name in properties)) {
          properties[param.name] = paramToProperty(param)
        }
        if (param.required && !required.includes(param.name)) {
          required.push(param.name)
        }
      }
    }
  } else {
    // Single action: use its parameters directly
    const action = manifest.actions[0]
    for (const param of action.parameters) {
      properties[param.name] = paramToProperty(param)
      if (param.required) {
        required.push(param.name)
      }
    }
  }

  return {
    type: 'object',
    properties,
    required: required.length > 0 ? required : undefined,
    additionalProperties: false,
  }
}

function paramToProperty(param: SkillParameter): ToolSchema['properties'][string] {
  const prop: ToolSchema['properties'][string] = {
    type: param.type,
    description: param.description,
  }

  if (param.enum !== undefined) {
    prop.enum = param.enum
  }

  if (param.default !== undefined) {
    prop.default = param.default
  }

  return prop
}
