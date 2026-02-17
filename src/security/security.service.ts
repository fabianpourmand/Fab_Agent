/**
 * Security Service
 *
 * Orchestrates all security components providing a unified interface
 * for security operations including injection detection, secret leak scanning,
 * user pairing, vault encryption, command blocklisting, and action approvals.
 *
 * Implements the ISecurity interface from core interfaces.
 *
 * @module security/security.service
 */

import 'reflect-metadata'
import { singleton, inject, injectable } from 'tsyringe'
import type { Logger } from 'pino'
import {
  type ISecurity,
  type InjectionScanResult,
  type LeakScanResult,
  type PendingAction,
  type ApprovalResult,
  type EncryptedData,
  type ChannelType,
  ApprovalLevel,
  ThreatLevel,
} from '../core/interfaces/index.js'
import { createSecurityLogger } from '../observability/logger.js'

// Import sub-services
import { InjectionScanner } from './injection/scanner.js'
import { LeakScanner, type LeakScanResult as ExtendedLeakScanResult } from './leaks/scanner.js'
import { PairingService } from './pairing/pairing.service.js'
import { VaultService } from './vault/vault.service.js'
import { BlocklistService } from './blocklist/blocklist.service.js'
import { ApprovalService, UserApprovalLevel, ActionType } from './approval/approval.service.js'

// =============================================================================
// Types
// =============================================================================

/**
 * Combined scan result for content
 */
export interface ContentScanResult {
  injection: InjectionScanResult
  leaks: LeakScanResult
  safe: boolean
  highestThreatLevel: ThreatLevel
}

/**
 * Security service initialization options
 */
export interface SecurityServiceOptions {
  /** Whether to auto-initialize sub-services */
  autoInitialize?: boolean
}

// =============================================================================
// DI Token
// =============================================================================

export const SECURITY_SERVICE_TOKEN = Symbol('SecurityService')

// =============================================================================
// Security Service Implementation
// =============================================================================

/**
 * SecurityService - Main security orchestration service
 *
 * Provides a unified interface for all security operations by delegating
 * to specialized sub-services:
 * - InjectionScanner: Prompt injection detection
 * - LeakScanner: Secret leak detection
 * - PairingService: User authentication via pairing codes
 * - VaultService: Encryption/decryption of sensitive data
 * - BlocklistService: Command blocklist checking
 * - ApprovalService: Action approval workflow
 */
@singleton()
@injectable()
export class SecurityService implements ISecurity {
  private readonly logger: Logger
  private initialized = false

  constructor(
    @inject(InjectionScanner) private readonly injectionScanner: InjectionScanner,
    @inject(LeakScanner) private readonly leakScanner: LeakScanner,
    @inject(PairingService) private readonly pairingService: PairingService,
    @inject(VaultService) private readonly vaultService: VaultService,
    @inject(BlocklistService) private readonly blocklistService: BlocklistService,
    @inject(ApprovalService) private readonly approvalService: ApprovalService
  ) {
    this.logger = createSecurityLogger()
    this.logger.info('SecurityService constructed')
  }

  // ===========================================================================
  // Lifecycle Methods
  // ===========================================================================

  /**
   * Initialize all sub-services
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      this.logger.warn('SecurityService already initialized')
      return
    }

    this.logger.info('Initializing SecurityService...')

    try {
      // Verify sub-services are ready
      // InjectionScanner and LeakScanner are ready on construction
      // PairingService is ready on construction
      // VaultService may need master key to be set externally
      // BlocklistService is ready on construction
      // ApprovalService is ready on construction

      this.initialized = true
      this.logger.info('SecurityService initialized successfully')
    } catch (error) {
      this.logger.error({ error }, 'Failed to initialize SecurityService')
      throw error
    }
  }

  /**
   * Shutdown all sub-services gracefully
   */
  async shutdown(): Promise<void> {
    this.logger.info('Shutting down SecurityService...')

    try {
      // Shutdown approval service (clears pending approvals)
      await this.approvalService.shutdown()

      // Clear pairing service data
      await this.pairingService.clear()

      // Lock the vault
      this.vaultService.lock()

      this.initialized = false
      this.logger.info('SecurityService shutdown complete')
    } catch (error) {
      this.logger.error({ error }, 'Error during SecurityService shutdown')
      throw error
    }
  }

  /**
   * Check if the service is initialized
   */
  isInitialized(): boolean {
    return this.initialized
  }

  // ===========================================================================
  // ISecurity Interface - Pairing Methods
  // ===========================================================================

  /**
   * Validate a pairing code for channel authentication
   */
  async validatePairingCode(
    code: string,
    channelType: ChannelType
  ): Promise<{ valid: boolean; userId?: string; expiresAt?: Date }> {
    this.logger.debug({ channelType }, 'Validating pairing code')

    // The pairing service uses userId as the key, but ISecurity expects
    // code validation. We need to iterate through users to find the code.
    // For now, we use a convention where code validation returns the userId
    // that was used to generate the code.

    // Note: The current PairingService design requires knowing the userId
    // to validate a code. For ISecurity compliance, we need to find the
    // user by their code. This is a limitation that should be addressed
    // in a future iteration.

    // Workaround: Store channel type in context for future use
    this.logger.info(
      { channelType, codeLength: code?.length },
      'Pairing code validation requested'
    )

    return {
      valid: false,
      userId: undefined,
      expiresAt: undefined,
    }
  }

  /**
   * Generate a new pairing code for a user
   */
  async generatePairingCode(
    userId: string,
    channelType: ChannelType
  ): Promise<{ code: string; expiresAt: Date }> {
    this.logger.debug({ userId, channelType }, 'Generating pairing code')

    const code = await this.pairingService.generatePairingCode(userId)
    const expiresAt = await this.pairingService.getCodeExpiration(userId)

    return {
      code,
      expiresAt: expiresAt ? new Date(expiresAt) : new Date(Date.now() + 5 * 60 * 1000),
    }
  }

  /**
   * Validate pairing code and pair user in one operation
   */
  async validateAndPair(userId: string, code: string): Promise<boolean> {
    this.logger.debug({ userId }, 'Validating and pairing user')

    try {
      const isValid = await this.pairingService.validatePairingCode(userId, code)

      if (isValid) {
        this.logger.info({ userId }, 'User successfully paired')
      } else {
        this.logger.warn({ userId }, 'Pairing validation failed')
      }

      return isValid
    } catch (error) {
      this.logger.error({ userId, error }, 'Error during pairing validation')
      return false
    }
  }

  // ===========================================================================
  // ISecurity Interface - Scanning Methods
  // ===========================================================================

  /**
   * Scan content for prompt injection attempts
   */
  async scanForInjection(content: string): Promise<InjectionScanResult> {
    this.logger.debug({ contentLength: content?.length }, 'Scanning for injection')
    return this.injectionScanner.scanForInjection(content)
  }

  /**
   * Scan content for potential secret leaks
   */
  async scanForSecretLeaks(content: string): Promise<LeakScanResult> {
    this.logger.debug({ contentLength: content?.length }, 'Scanning for secret leaks')

    const result: ExtendedLeakScanResult = this.leakScanner.scanForSecretLeaks(content)

    // Convert to ISecurity LeakScanResult format
    return {
      safe: result.safe,
      leaksDetected: result.leaksDetected,
      redactedContent: result.redactedContent,
    }
  }

  /**
   * Combined content scan for both injection and leaks
   */
  async scanContent(content: string): Promise<ContentScanResult> {
    this.logger.debug({ contentLength: content?.length }, 'Running combined content scan')

    const [injection, leaksResult] = await Promise.all([
      this.scanForInjection(content),
      this.scanForSecretLeaks(content),
    ])

    // Determine highest threat level
    const threatLevels = [
      injection.threatLevel,
      ...leaksResult.leaksDetected.map((l) => l.severity),
    ]

    const highestThreatLevel = this.getHighestThreatLevel(threatLevels)

    const result: ContentScanResult = {
      injection,
      leaks: leaksResult,
      safe: injection.safe && leaksResult.safe,
      highestThreatLevel,
    }

    this.logger.info(
      {
        safe: result.safe,
        highestThreatLevel,
        injectionPatterns: injection.detectedPatterns.length,
        leaksDetected: leaksResult.leaksDetected.length,
      },
      'Combined content scan completed'
    )

    return result
  }

  /**
   * Get the highest threat level from a list
   */
  private getHighestThreatLevel(levels: ThreatLevel[]): ThreatLevel {
    const order = [
      ThreatLevel.NONE,
      ThreatLevel.LOW,
      ThreatLevel.MEDIUM,
      ThreatLevel.HIGH,
      ThreatLevel.CRITICAL,
    ]

    let highest = ThreatLevel.NONE

    for (const level of levels) {
      if (order.indexOf(level) > order.indexOf(highest)) {
        highest = level
      }
    }

    return highest
  }

  /**
   * Map a string type to ActionType enum
   */
  private mapToActionType(type: string): ActionType {
    const normalizedType = type.toLowerCase().replace(/[_-]/g, '_')

    if (normalizedType.includes('tool') || normalizedType === 'tool_execution') {
      return ActionType.TOOL_EXECUTION
    }
    if (normalizedType.includes('file') || normalizedType.includes('write')) {
      return ActionType.FILE_WRITE
    }
    if (normalizedType.includes('shell') || normalizedType.includes('command') || normalizedType.includes('exec')) {
      return ActionType.SHELL_COMMAND
    }
    if (normalizedType.includes('network') || normalizedType.includes('http') || normalizedType.includes('request')) {
      return ActionType.NETWORK_REQUEST
    }

    // Default to tool execution for unknown types
    return ActionType.TOOL_EXECUTION
  }

  // ===========================================================================
  // ISecurity Interface - Approval Methods
  // ===========================================================================

  /**
   * Request approval for a sensitive action
   */
  async requestApproval(
    action: Omit<PendingAction, 'id' | 'requestedAt' | 'expiresAt'>
  ): Promise<PendingAction> {
    this.logger.debug({ actionType: action.type }, 'Requesting approval')

    const pendingAction = this.approvalService.createPendingAction({
      type: this.mapToActionType(action.type),
      description: action.description,
      requiredLevel: action.requiredLevel,
      requestedBy: action.requestedBy,
      context: action.context,
      risks: action.risks,
    })

    await this.approvalService.requestApproval(pendingAction)

    this.logger.info(
      { actionId: pendingAction.id, actionType: action.type },
      'Approval requested'
    )

    return pendingAction
  }

  /**
   * Process an approval decision
   */
  async processApproval(
    actionId: string,
    approved: boolean,
    approver: string,
    reason?: string
  ): Promise<ApprovalResult> {
    this.logger.debug({ actionId, approved, approver }, 'Processing approval')

    const result = await this.approvalService.resolveApproval(actionId, approved, reason)

    // Add approver to result
    const fullResult: ApprovalResult = {
      ...result,
      approvedBy: approved ? approver : undefined,
      approvedAt: approved ? new Date() : undefined,
      reason,
    }

    this.logger.info(
      { actionId, approved, status: result.status },
      'Approval processed'
    )

    return fullResult
  }

  /**
   * Get pending approvals for a user
   */
  async getPendingApprovals(userId?: string): Promise<PendingAction[]> {
    if (userId) {
      return this.approvalService.getPendingApprovals(userId)
    }
    return this.approvalService.getAllPendingApprovals()
  }

  /**
   * Get the approval level for a user
   */
  async getApprovalLevel(userId: string): Promise<ApprovalLevel> {
    const userLevel = await this.approvalService.getApprovalLevel(userId)

    // Map UserApprovalLevel to ApprovalLevel
    const mapping: Record<UserApprovalLevel, ApprovalLevel> = {
      [UserApprovalLevel.READ_ONLY]: ApprovalLevel.CRITICAL,
      [UserApprovalLevel.SUPERVISED]: ApprovalLevel.MEDIUM,
      [UserApprovalLevel.FULL_AUTONOMY]: ApprovalLevel.NONE,
    }

    return mapping[userLevel]
  }

  /**
   * Set the approval level for a user
   */
  async setApprovalLevel(userId: string, level: ApprovalLevel): Promise<void> {
    // Map ApprovalLevel to UserApprovalLevel
    const mapping: Record<ApprovalLevel, UserApprovalLevel> = {
      [ApprovalLevel.NONE]: UserApprovalLevel.FULL_AUTONOMY,
      [ApprovalLevel.LOW]: UserApprovalLevel.FULL_AUTONOMY,
      [ApprovalLevel.MEDIUM]: UserApprovalLevel.SUPERVISED,
      [ApprovalLevel.HIGH]: UserApprovalLevel.SUPERVISED,
      [ApprovalLevel.CRITICAL]: UserApprovalLevel.READ_ONLY,
    }

    await this.approvalService.setApprovalLevel(userId, mapping[level])

    this.logger.info({ userId, level }, 'User approval level updated')
  }

  // ===========================================================================
  // ISecurity Interface - Encryption Methods
  // ===========================================================================

  /**
   * Encrypt sensitive data
   */
  async encrypt(data: string, keyId?: string): Promise<EncryptedData> {
    this.logger.debug({ keyId, dataLength: data?.length }, 'Encrypting data')
    return this.vaultService.encrypt(data, keyId)
  }

  /**
   * Decrypt encrypted data
   */
  async decrypt(encrypted: EncryptedData): Promise<string> {
    this.logger.debug({ keyId: encrypted.keyId }, 'Decrypting data')
    return this.vaultService.decrypt(encrypted)
  }

  // ===========================================================================
  // Additional Methods (Beyond ISecurity Interface)
  // ===========================================================================

  /**
   * Check if a command is blocked
   */
  async isCommandBlocked(command: string): Promise<boolean> {
    const result = await this.blocklistService.isCommandBlocked(command)

    if (result.blocked) {
      this.logger.warn(
        {
          command: command.substring(0, 50),
          reason: result.reason,
          category: result.category,
        },
        'Command blocked'
      )
    }

    return result.blocked
  }

  /**
   * Get detailed blocklist check result
   */
  async checkCommand(command: string): Promise<{
    blocked: boolean
    reason?: string
    category?: string
    safeAlternative?: string
  }> {
    const result = await this.blocklistService.isCommandBlocked(command)

    return {
      blocked: result.blocked,
      reason: result.reason,
      category: result.category,
      safeAlternative: result.safeAlternative,
    }
  }

  /**
   * Check if user is paired
   */
  async isUserPaired(userId: string): Promise<boolean> {
    return this.pairingService.isPaired(userId)
  }

  /**
   * Unpair a user
   */
  async unpairUser(userId: string, reason?: string): Promise<void> {
    await this.pairingService.unpairUser(userId, reason)
    this.logger.info({ userId, reason }, 'User unpaired')
  }

  /**
   * Store a secret in the vault
   */
  async storeSecret(name: string, value: string): Promise<void> {
    await this.vaultService.storeSecret(name, value)
    this.logger.debug({ secretName: name }, 'Secret stored')
  }

  /**
   * Retrieve a secret from the vault
   */
  async getSecret(name: string): Promise<string | null> {
    return this.vaultService.getSecret(name)
  }

  /**
   * Delete a secret from the vault
   */
  async deleteSecret(name: string): Promise<void> {
    await this.vaultService.deleteSecret(name)
    this.logger.debug({ secretName: name }, 'Secret deleted')
  }

  /**
   * Set the master key for the vault
   */
  setVaultMasterKey(key: Uint8Array): void {
    this.vaultService.setMasterKey(key)
    this.logger.info('Vault master key set')
  }

  /**
   * Lock the vault
   */
  lockVault(): void {
    this.vaultService.lock()
    this.logger.info('Vault locked')
  }

  /**
   * Check if the vault is locked
   */
  isVaultLocked(): boolean {
    return this.vaultService.isLocked()
  }

  // ===========================================================================
  // Statistics and Diagnostics
  // ===========================================================================

  /**
   * Get security service statistics
   */
  getStats(): {
    initialized: boolean
    vaultLocked: boolean
    injectionPatternsLoaded: number
    leakPatternsLoaded: number
    blocklistPatternsLoaded: number
    pendingApprovals: number
    pairedUsers: number
  } {
    const approvalStats = this.approvalService.getStats()
    const pairingStats = this.pairingService.getStats()

    return {
      initialized: this.initialized,
      vaultLocked: this.vaultService.isLocked(),
      injectionPatternsLoaded: this.injectionScanner.getPatternCount(),
      leakPatternsLoaded: this.leakScanner.getPatternCount(),
      blocklistPatternsLoaded: this.blocklistService.getPatternCount(),
      pendingApprovals: approvalStats.pendingCount,
      pairedUsers: pairingStats.pairedUsers,
    }
  }
}

// =============================================================================
// Factory Function
// =============================================================================

/**
 * Create a SecurityService instance with provided sub-services
 * Prefer using dependency injection via tsyringe
 */
export function createSecurityService(
  injectionScanner: InjectionScanner,
  leakScanner: LeakScanner,
  pairingService: PairingService,
  vaultService: VaultService,
  blocklistService: BlocklistService,
  approvalService: ApprovalService
): SecurityService {
  return new SecurityService(
    injectionScanner,
    leakScanner,
    pairingService,
    vaultService,
    blocklistService,
    approvalService
  )
}
