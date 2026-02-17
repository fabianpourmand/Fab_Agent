import { z } from 'zod'
import { ApprovalLevel } from '../../core/interfaces/index.js'

// ============================================================================
// Skill Manifest Schemas
// ============================================================================

export const SkillParameterSchema = z.object({
  name: z.string(),
  type: z.enum(['string', 'number', 'boolean', 'array', 'object']),
  description: z.string(),
  required: z.boolean().default(false),
  default: z.unknown().optional(),
  enum: z.array(z.string()).optional(),
})

export const SkillActionSchema = z.object({
  name: z.string(),
  description: z.string(),
  parameters: z.array(SkillParameterSchema).default([]),
  returns: z.object({ type: z.string(), description: z.string() }).optional(),
})

export const SkillManifestSchema = z.object({
  name: z.string().min(1).max(64).regex(/^[a-z][a-z0-9-]*$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  description: z.string(),
  author: z.string().optional(),
  license: z.string().optional(),
  entrypoint: z.string(),
  runtime: z.enum(['node', 'deno', 'python']).default('node'),
  actions: z.array(SkillActionSchema).min(1),
  approvalLevel: z.nativeEnum(ApprovalLevel).default(ApprovalLevel.MEDIUM),
  permissions: z.array(z.enum(['network', 'filesystem', 'shell', 'env'])).default([]),
  dependencies: z.record(z.string(), z.string()).optional(),
  tags: z.array(z.string()).default([]),
  config: z.record(z.string(), z.object({
    type: z.string(),
    description: z.string(),
    required: z.boolean().optional(),
    default: z.unknown().optional(),
  })).optional(),
})

export type SkillManifest = z.infer<typeof SkillManifestSchema>
export type SkillAction = z.infer<typeof SkillActionSchema>
export type SkillParameter = z.infer<typeof SkillParameterSchema>
