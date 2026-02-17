import 'reflect-metadata'
import { singleton, inject } from 'tsyringe'
import { z } from 'zod'
import {
  ApprovalLevel,
  ApprovalStatus,
  PendingAction,
  ApprovalResult,
  ThreatLevel,
  PendingActionSchema,
  ApprovalResultSchema,
} from '../../core/interfaces/index.js'
import {
  MessageBus,
  EventTypes,
  SecurityApprovalRequiredPayload,
  SecurityApprovalGrantedPayload,
  SecurityApprovalDeniedPayload,
} from '../../core/message-bus.js'

// =============================================================================
// Types and Schemas
// =============================================================================

/**
 * User approval level determines what actions require approval
 */
export enum UserApprovalLevel {
  READ_ONLY = 'read_only',
  SUPERVISED = 'supervised',
  FULL_AUTONOMY = 'full_autonomy',
}

/**
 * Action types that can be classified for approval
 */
export enum ActionType {
  TOOL_EXECUTION = 'tool_execution',
  FILE_WRITE = 'file_write',
  SHELL_COMMAND = 'shell_command',
  NETWORK_REQUEST = 'network_request',
}

/**
 * Risk levels for actions
 */
export enum RiskLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

// Zod schemas for validation
export const UserApprovalLevelSchema = z.nativeEnum(UserApprovalLevel)

export const ActionTypeSchema = z.nativeEnum(ActionType)

export const RiskLevelSchema = z.nativeEnum(RiskLevel)

export const ApprovalRequestSchema = z.object({
  type: ActionTypeSchema,
  description: z.string().min(1),
  requiredLevel: z.nativeEnum(ApprovalLevel),
  requestedBy: z.string().min(1),
  context: z.record(z.string(), z.unknown()).optional(),
  risks: z.array(z.object({
    description: z.string(),
    severity: z.nativeEnum(ThreatLevel),
  })).optional(),
  riskLevel: RiskLevelSchema.optional(),
  toolName: z.string().optional(),
  agentId: z.string().optional(),
})

export type ApprovalRequest = z.infer<typeof ApprovalRequestSchema>

export const UserLevelConfigSchema = z.object({
  userId: z.string().min(1),
  level: UserApprovalLevelSchema,
  updatedAt: z.date().default(() => new Date()),
  updatedBy: z.string().optional(),
})

export type UserLevelConfig = z.infer<typeof UserLevelConfigSchema>

export const ApprovalServiceConfigSchema = z.object({
  defaultTimeoutMs: z.number().int().positive().default(5 * 60 * 1000), // 5 minutes
  defaultUserLevel: UserApprovalLevelSchema.default(UserApprovalLevel.SUPERVISED),
  autoCleanupIntervalMs: z.number().int().positive().default(60 * 1000), // 1 minute
  enableAutoCleanup: z.boolean().default(true),
})

export type ApprovalServiceConfig = z.infer<typeof ApprovalServiceConfigSchema>

// =============================================================================
// Risk Level to Approval Level Mapping
// =============================================================================

const RISK_TO_APPROVAL_LEVEL: Record<RiskLevel, ApprovalLevel> = {
  [RiskLevel.LOW]: ApprovalLevel.LOW,
  [RiskLevel.MEDIUM]: ApprovalLevel.MEDIUM,
  [RiskLevel.HIGH]: ApprovalLevel.HIGH,
  [RiskLevel.CRITICAL]: ApprovalLevel.CRITICAL,
}

const ACTION_TYPE_BASE_RISK: Record<ActionType, RiskLevel> = {
  [ActionType.TOOL_EXECUTION]: RiskLevel.MEDIUM,
  [ActionType.FILE_WRITE]: RiskLevel.HIGH,
  [ActionType.SHELL_COMMAND]: RiskLevel.CRITICAL,
  [ActionType.NETWORK_REQUEST]: RiskLevel.MEDIUM,
}

// =============================================================================
// ApprovalService Implementation
// =============================================================================

@singleton()
export class ApprovalService {
  private pendingActions: Map<string, PendingAction>
  private userLevels: Map<string, UserLevelConfig>
  private config: ApprovalServiceConfig
  private cleanupTimer: NodeJS.Timeout | null

  constructor(
    @inject(MessageBus) private readonly messageBus: MessageBus,
    config?: Partial<ApprovalServiceConfig>
  ) {
    this.pendingActions = new Map()
    this.userLevels = new Map()
    this.config = ApprovalServiceConfigSchema.parse(config ?? {})
    this.cleanupTimer = null

    if (this.config.enableAutoCleanup) {
      this.startAutoCleanup()
    }
  }

  // ---------------------------------------------------------------------------
  // Pending Actions Management
  // ---------------------------------------------------------------------------

  /**
   * Request approval for an action
   * @param action The action requiring approval
   * @returns Promise resolving to ApprovalResult
   */
  async requestApproval(action: PendingAction): Promise<ApprovalResult> {
    // Validate the action
    const validatedAction = PendingActionSchema.parse(action)

    // Store the pending action
    this.pendingActions.set(validatedAction.id, validatedAction)

    // Emit approval required event
    const payload: SecurityApprovalRequiredPayload = {
      approvalId: validatedAction.id,
      toolName: validatedAction.context?.toolName as string ?? 'unknown',
      toolId: validatedAction.id,
      agentId: validatedAction.context?.agentId as string ?? 'unknown',
      userId: validatedAction.requestedBy,
      action: validatedAction.type,
      reason: validatedAction.description,
      parameters: validatedAction.context ?? {},
      expiresAt: validatedAction.expiresAt.getTime(),
    }

    await this.messageBus.emit(EventTypes.SECURITY_APPROVAL_REQUIRED, payload)

    // Return pending result
    return ApprovalResultSchema.parse({
      actionId: validatedAction.id,
      status: ApprovalStatus.PENDING,
    })
  }

  /**
   * Get all pending approvals for a user
   * @param userId The user ID to filter by
   * @returns Promise resolving to array of PendingAction
   */
  async getPendingApprovals(userId: string): Promise<PendingAction[]> {
    z.string().min(1).parse(userId)

    const now = new Date()
    const pending: PendingAction[] = []

    for (const action of this.pendingActions.values()) {
      if (action.requestedBy === userId && action.expiresAt > now) {
        pending.push(action)
      }
    }

    return pending
  }

  /**
   * Get all pending approvals (for admin/supervisor use)
   * @returns Promise resolving to array of all PendingAction
   */
  async getAllPendingApprovals(): Promise<PendingAction[]> {
    const now = new Date()
    const pending: PendingAction[] = []

    for (const action of this.pendingActions.values()) {
      if (action.expiresAt > now) {
        pending.push(action)
      }
    }

    return pending
  }

  /**
   * Resolve an approval request
   * @param actionId The action ID to resolve
   * @param approved Whether the action is approved
   * @param reason Optional reason for the decision
   * @returns Promise resolving to ApprovalResult
   */
  async resolveApproval(
    actionId: string,
    approved: boolean,
    reason?: string
  ): Promise<ApprovalResult> {
    z.string().min(1).parse(actionId)

    const action = this.pendingActions.get(actionId)

    if (!action) {
      return ApprovalResultSchema.parse({
        actionId,
        status: ApprovalStatus.EXPIRED,
        reason: 'Action not found or already processed',
      })
    }

    const now = new Date()

    // Check if expired
    if (action.expiresAt <= now) {
      this.pendingActions.delete(actionId)
      return ApprovalResultSchema.parse({
        actionId,
        status: ApprovalStatus.EXPIRED,
        reason: 'Action has expired',
      })
    }

    // Remove from pending
    this.pendingActions.delete(actionId)

    const status = approved ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED
    const result = ApprovalResultSchema.parse({
      actionId,
      status,
      approvedAt: now,
      approvedBy: action.requestedBy, // Will be overridden by caller if needed
      reason,
    })

    // Emit appropriate event
    if (approved) {
      const grantedPayload: SecurityApprovalGrantedPayload = {
        approvalId: actionId,
        toolName: action.context?.toolName as string ?? 'unknown',
        toolId: actionId,
        approvedBy: action.requestedBy,
        approvedAt: now.getTime(),
      }
      await this.messageBus.emit(EventTypes.SECURITY_APPROVAL_GRANTED, grantedPayload)
    } else {
      const deniedPayload: SecurityApprovalDeniedPayload = {
        approvalId: actionId,
        toolName: action.context?.toolName as string ?? 'unknown',
        toolId: actionId,
        deniedBy: action.requestedBy,
        deniedAt: now.getTime(),
        reason,
      }
      await this.messageBus.emit(EventTypes.SECURITY_APPROVAL_DENIED, deniedPayload)
    }

    return result
  }

  // ---------------------------------------------------------------------------
  // User Level Management
  // ---------------------------------------------------------------------------

  /**
   * Get the approval level for a user
   * @param userId The user ID
   * @returns Promise resolving to UserApprovalLevel
   */
  async getApprovalLevel(userId: string): Promise<UserApprovalLevel> {
    z.string().min(1).parse(userId)

    const config = this.userLevels.get(userId)
    return config?.level ?? this.config.defaultUserLevel
  }

  /**
   * Set the approval level for a user
   * @param userId The user ID
   * @param level The approval level to set
   * @param updatedBy Optional ID of who made the change
   */
  async setApprovalLevel(
    userId: string,
    level: UserApprovalLevel,
    updatedBy?: string
  ): Promise<void> {
    z.string().min(1).parse(userId)
    UserApprovalLevelSchema.parse(level)

    const config: UserLevelConfig = {
      userId,
      level,
      updatedAt: new Date(),
      updatedBy,
    }

    this.userLevels.set(userId, config)
  }

  /**
   * Remove approval level configuration for a user (revert to default)
   * @param userId The user ID
   */
  async removeApprovalLevel(userId: string): Promise<boolean> {
    z.string().min(1).parse(userId)
    return this.userLevels.delete(userId)
  }

  // ---------------------------------------------------------------------------
  // Action Classification
  // ---------------------------------------------------------------------------

  /**
   * Determine if an action requires approval based on user level and action properties
   * @param userId The user ID
   * @param action The action to check
   * @returns Promise resolving to boolean indicating if approval is required
   */
  async requiresApproval(
    userId: string,
    action: Omit<PendingAction, 'id' | 'requestedAt' | 'expiresAt'>
  ): Promise<boolean> {
    z.string().min(1).parse(userId)

    const userLevel = await this.getApprovalLevel(userId)

    // READ_ONLY users cannot execute anything, so everything requires approval
    // (which will always be denied for write operations)
    if (userLevel === UserApprovalLevel.READ_ONLY) {
      return true
    }

    // FULL_AUTONOMY users don't require approval for anything
    if (userLevel === UserApprovalLevel.FULL_AUTONOMY) {
      return false
    }

    // SUPERVISED users: check based on action type and risk level
    // Get the risk level from the action or determine from type
    const riskLevel = this.determineRiskLevel(action)
    const requiredApprovalLevel = RISK_TO_APPROVAL_LEVEL[riskLevel]

    // In supervised mode, any action that is not low risk requires approval
    return requiredApprovalLevel !== ApprovalLevel.LOW &&
           requiredApprovalLevel !== ApprovalLevel.NONE
  }

  /**
   * Determine the risk level of an action
   * @param action The action to evaluate
   * @returns The determined RiskLevel
   */
  private determineRiskLevel(
    action: Omit<PendingAction, 'id' | 'requestedAt' | 'expiresAt'>
  ): RiskLevel {
    // Check if risks are explicitly provided
    if (action.risks && action.risks.length > 0) {
      // Return the highest severity risk
      const severities = action.risks.map(r => r.severity)
      if (severities.includes(ThreatLevel.CRITICAL)) return RiskLevel.CRITICAL
      if (severities.includes(ThreatLevel.HIGH)) return RiskLevel.HIGH
      if (severities.includes(ThreatLevel.MEDIUM)) return RiskLevel.MEDIUM
      if (severities.includes(ThreatLevel.LOW)) return RiskLevel.LOW
    }

    // Determine from action type
    const actionType = this.mapTypeToActionType(action.type)
    if (actionType) {
      return ACTION_TYPE_BASE_RISK[actionType]
    }

    // Default to medium risk for unknown action types
    return RiskLevel.MEDIUM
  }

  /**
   * Map a string type to ActionType enum
   * @param type The type string from PendingAction
   * @returns The matching ActionType or undefined
   */
  private mapTypeToActionType(type: string): ActionType | undefined {
    const normalizedType = type.toLowerCase().replace(/[_-]/g, '_')

    if (normalizedType.includes('tool') || normalizedType === ActionType.TOOL_EXECUTION) {
      return ActionType.TOOL_EXECUTION
    }
    if (normalizedType.includes('file') || normalizedType.includes('write') ||
        normalizedType === ActionType.FILE_WRITE) {
      return ActionType.FILE_WRITE
    }
    if (normalizedType.includes('shell') || normalizedType.includes('command') ||
        normalizedType.includes('exec') || normalizedType === ActionType.SHELL_COMMAND) {
      return ActionType.SHELL_COMMAND
    }
    if (normalizedType.includes('network') || normalizedType.includes('http') ||
        normalizedType.includes('request') || normalizedType === ActionType.NETWORK_REQUEST) {
      return ActionType.NETWORK_REQUEST
    }

    return undefined
  }

  /**
   * Create a PendingAction with auto-generated id and timestamps
   * @param request The approval request details
   * @returns A complete PendingAction
   */
  createPendingAction(request: ApprovalRequest): PendingAction {
    const validated = ApprovalRequestSchema.parse(request)
    const now = new Date()
    const expiresAt = new Date(now.getTime() + this.config.defaultTimeoutMs)

    return PendingActionSchema.parse({
      id: crypto.randomUUID(),
      type: validated.type,
      description: validated.description,
      requiredLevel: validated.requiredLevel,
      requestedBy: validated.requestedBy,
      requestedAt: now,
      expiresAt,
      context: {
        ...validated.context,
        toolName: validated.toolName,
        agentId: validated.agentId,
        riskLevel: validated.riskLevel,
      },
      risks: validated.risks,
    })
  }

  // ---------------------------------------------------------------------------
  // Timeout Handling
  // ---------------------------------------------------------------------------

  /**
   * Clean up expired pending actions
   * @returns Promise resolving to number of expired actions removed
   */
  async cleanupExpired(): Promise<number> {
    const now = new Date()
    let cleanedCount = 0

    for (const [actionId, action] of this.pendingActions) {
      if (action.expiresAt <= now) {
        this.pendingActions.delete(actionId)
        cleanedCount++

        // Emit denied event for expired action
        const deniedPayload: SecurityApprovalDeniedPayload = {
          approvalId: actionId,
          toolName: action.context?.toolName as string ?? 'unknown',
          toolId: actionId,
          deniedBy: 'system',
          deniedAt: now.getTime(),
          reason: 'Action expired without approval',
        }

        await this.messageBus.emit(EventTypes.SECURITY_APPROVAL_DENIED, deniedPayload)
      }
    }

    return cleanedCount
  }

  /**
   * Start automatic cleanup of expired actions
   */
  private startAutoCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer)
    }

    this.cleanupTimer = setInterval(async () => {
      try {
        await this.cleanupExpired()
      } catch {
        // Silently handle cleanup errors to avoid breaking the interval
      }
    }, this.config.autoCleanupIntervalMs)

    // Prevent the timer from keeping the process alive
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref()
    }
  }

  /**
   * Stop automatic cleanup
   */
  stopAutoCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer)
      this.cleanupTimer = null
    }
  }

  // ---------------------------------------------------------------------------
  // Configuration & Lifecycle
  // ---------------------------------------------------------------------------

  /**
   * Update service configuration
   * @param config Partial configuration to update
   */
  updateConfig(config: Partial<ApprovalServiceConfig>): void {
    this.config = ApprovalServiceConfigSchema.parse({
      ...this.config,
      ...config,
    })

    // Update auto-cleanup if needed
    if (this.config.enableAutoCleanup && !this.cleanupTimer) {
      this.startAutoCleanup()
    } else if (!this.config.enableAutoCleanup && this.cleanupTimer) {
      this.stopAutoCleanup()
    }
  }

  /**
   * Get current configuration
   */
  getConfig(): ApprovalServiceConfig {
    return { ...this.config }
  }

  /**
   * Get service statistics
   */
  getStats(): {
    pendingCount: number
    userLevelCount: number
    config: ApprovalServiceConfig
  } {
    return {
      pendingCount: this.pendingActions.size,
      userLevelCount: this.userLevels.size,
      config: this.getConfig(),
    }
  }

  /**
   * Shutdown the service and cleanup resources
   */
  async shutdown(): Promise<void> {
    this.stopAutoCleanup()

    // Auto-deny all pending actions
    const now = new Date()
    for (const [actionId, action] of this.pendingActions) {
      const deniedPayload: SecurityApprovalDeniedPayload = {
        approvalId: actionId,
        toolName: action.context?.toolName as string ?? 'unknown',
        toolId: actionId,
        deniedBy: 'system',
        deniedAt: now.getTime(),
        reason: 'Service shutdown - action auto-denied',
      }

      await this.messageBus.emit(EventTypes.SECURITY_APPROVAL_DENIED, deniedPayload)
    }

    this.pendingActions.clear()
    this.userLevels.clear()
  }
}

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Creates a new ApprovalService instance.
 * Prefer using dependency injection via tsyringe.
 */
export function createApprovalService(
  messageBus: MessageBus,
  config?: Partial<ApprovalServiceConfig>
): ApprovalService {
  return new ApprovalService(messageBus, config)
}
