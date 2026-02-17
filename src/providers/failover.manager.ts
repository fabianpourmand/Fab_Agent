/**
 * Failover Manager
 *
 * Implements IProviderFactory with automatic failover, health tracking,
 * and priority-based provider selection. Supports circuit breaking.
 */

import {
  IProvider,
  IProviderFactory,
  CompletionRequest,
  CompletionResponse,
  StreamChunk,
  HealthStatus,
  ProviderCapability
} from '../core/interfaces/index.js'

// =============================================================================
// CIRCUIT BREAKER
// =============================================================================

interface CircuitBreakerState {
  failures: number
  lastFailureAt: number
  state: 'closed' | 'open' | 'half-open'
}

const CIRCUIT_BREAKER_THRESHOLD = 3       // failures before opening
const CIRCUIT_BREAKER_TIMEOUT_MS = 60_000 // 1 minute before trying again

// =============================================================================
// FAILOVER MANAGER
// =============================================================================

export interface FailoverManagerConfig {
  /** Max retries per provider before trying next */
  maxRetriesPerProvider?: number
  /** Delay between retries in ms */
  retryDelayMs?: number
  /** Health check interval in ms */
  healthCheckIntervalMs?: number
}

export class FailoverManager implements IProviderFactory {
  private providers = new Map<string, IProvider>()
  private circuitBreakers = new Map<string, CircuitBreakerState>()
  private healthCheckTimer?: NodeJS.Timeout
  private config: Required<FailoverManagerConfig>

  constructor(config: FailoverManagerConfig = {}) {
    this.config = {
      maxRetriesPerProvider: config.maxRetriesPerProvider ?? 2,
      retryDelayMs: config.retryDelayMs ?? 500,
      healthCheckIntervalMs: config.healthCheckIntervalMs ?? 60_000
    }
  }

  // ===========================================================================
  // IProviderFactory Implementation
  // ===========================================================================

  async create(name: string, _config: Record<string, unknown>): Promise<IProvider> {
    // Dynamic creation is handled externally; this method exists for interface compliance
    const existing = this.providers.get(name)
    if (existing) return existing
    throw new Error(`Provider "${name}" not registered. Register it first with .register()`)
  }

  get(name: string): IProvider | undefined {
    return this.providers.get(name)
  }

  list(): IProvider[] {
    return Array.from(this.providers.values()).sort((a, b) => a.priority - b.priority)
  }

  async getBest(capabilities?: ProviderCapability[]): Promise<IProvider | undefined> {
    const sorted = this.list()

    for (const provider of sorted) {
      // Skip open circuit breakers
      if (this.isCircuitOpen(provider.name)) continue

      // Check capability requirements
      if (capabilities && capabilities.length > 0) {
        const hasAll = capabilities.every(cap => provider.capabilities.includes(cap))
        if (!hasAll) continue
      }

      return provider
    }

    // All circuits open – return null, caller must handle
    return undefined
  }

  register(provider: IProvider): void {
    this.providers.set(provider.name, provider)
    this.circuitBreakers.set(provider.name, {
      failures: 0,
      lastFailureAt: 0,
      state: 'closed'
    })
  }

  unregister(name: string): boolean {
    this.circuitBreakers.delete(name)
    return this.providers.delete(name)
  }

  // ===========================================================================
  // FAILOVER COMPLETION
  // ===========================================================================

  /**
   * Complete with automatic failover across providers.
   * Tries providers in priority order, skipping open circuits.
   */
  async complete(
    request: CompletionRequest,
    preferredProvider?: string
  ): Promise<CompletionResponse> {
    const providers = this.getProviderOrder(preferredProvider, request)

    let lastError: Error | undefined

    for (const provider of providers) {
      if (this.isCircuitOpen(provider.name)) continue

      for (let attempt = 0; attempt < this.config.maxRetriesPerProvider; attempt++) {
        try {
          const response = await provider.complete(request)
          this.recordSuccess(provider.name)
          return response
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error))
          this.recordFailure(provider.name)

          if (attempt < this.config.maxRetriesPerProvider - 1) {
            await this.delay(this.config.retryDelayMs * (attempt + 1))
          }
        }
      }
    }

    throw lastError ?? new Error('All providers failed')
  }

  /**
   * Stream with automatic failover.
   * Note: Once streaming starts from a provider, it does not fail over mid-stream.
   */
  async *stream(
    request: CompletionRequest,
    preferredProvider?: string
  ): AsyncIterable<StreamChunk> {
    const providers = this.getProviderOrder(preferredProvider, request)

    let lastError: Error | undefined

    for (const provider of providers) {
      if (this.isCircuitOpen(provider.name)) continue

      try {
        this.recordSuccess(provider.name)
        yield* provider.stream(request)
        return
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
        this.recordFailure(provider.name)
      }
    }

    throw lastError ?? new Error('All providers failed')
  }

  // ===========================================================================
  // HEALTH MONITORING
  // ===========================================================================

  /**
   * Run health checks on all providers
   */
  async checkHealth(): Promise<Map<string, HealthStatus>> {
    const results = new Map<string, HealthStatus>()

    const checks = Array.from(this.providers.entries()).map(async ([name, provider]) => {
      try {
        const result = await provider.healthCheck()
        results.set(name, result.status)

        if (result.status === HealthStatus.HEALTHY) {
          this.recordSuccess(name)
        } else if (result.status === HealthStatus.UNHEALTHY) {
          this.recordFailure(name)
        }
      } catch {
        results.set(name, HealthStatus.UNHEALTHY)
        this.recordFailure(name)
      }
    })

    await Promise.allSettled(checks)
    return results
  }

  /**
   * Start periodic health checks
   */
  startHealthChecks(): void {
    if (this.healthCheckTimer) return

    this.healthCheckTimer = setInterval(
      () => { void this.checkHealth() },
      this.config.healthCheckIntervalMs
    )
  }

  /**
   * Stop periodic health checks
   */
  stopHealthChecks(): void {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer)
      this.healthCheckTimer = undefined
    }
  }

  /**
   * Get circuit breaker status for all providers
   */
  getCircuitStatus(): Map<string, CircuitBreakerState['state']> {
    const status = new Map<string, CircuitBreakerState['state']>()
    for (const [name] of this.circuitBreakers) {
      const state = this.getCircuitState(name)
      status.set(name, state)
    }
    return status
  }

  /**
   * Manually reset a circuit breaker
   */
  resetCircuit(providerName: string): void {
    const cb = this.circuitBreakers.get(providerName)
    if (cb) {
      cb.failures = 0
      cb.state = 'closed'
      cb.lastFailureAt = 0
    }
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  private getProviderOrder(preferredProvider: string | undefined, _request: CompletionRequest): IProvider[] {
    const all = this.list() // sorted by priority

    if (!preferredProvider) return all

    // Put preferred provider first if it exists
    const preferred = this.providers.get(preferredProvider)
    if (!preferred) return all

    return [preferred, ...all.filter(p => p.name !== preferredProvider)]
  }

  private isCircuitOpen(providerName: string): boolean {
    return this.getCircuitState(providerName) === 'open'
  }

  private getCircuitState(providerName: string): CircuitBreakerState['state'] {
    const cb = this.circuitBreakers.get(providerName)
    if (!cb) return 'closed'

    if (cb.state === 'open') {
      const elapsed = Date.now() - cb.lastFailureAt
      if (elapsed >= CIRCUIT_BREAKER_TIMEOUT_MS) {
        cb.state = 'half-open'
        return 'half-open'
      }
    }

    return cb.state
  }

  private recordSuccess(providerName: string): void {
    const cb = this.circuitBreakers.get(providerName)
    if (!cb) return

    cb.failures = 0
    cb.state = 'closed'
  }

  private recordFailure(providerName: string): void {
    const cb = this.circuitBreakers.get(providerName)
    if (!cb) return

    cb.failures++
    cb.lastFailureAt = Date.now()

    if (cb.failures >= CIRCUIT_BREAKER_THRESHOLD) {
      cb.state = 'open'
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
}
