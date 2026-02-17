/**
 * Heartbeat Service
 *
 * Manages periodic interval-based tasks (heartbeats).
 * Each registered heartbeat fires at a fixed interval using setInterval.
 * Heartbeats run independently of the cron engine.
 */

import { getRootLogger } from '../observability/logger.js'

// =============================================================================
// TYPES
// =============================================================================

export type HeartbeatHandler = (name: string, tick: number) => Promise<void>

export interface HeartbeatConfig {
  /** Interval in milliseconds */
  intervalMs: number
  /** Handler to invoke on each tick */
  handler: HeartbeatHandler
  /** Whether to run immediately on registration */
  runImmediately?: boolean
}

interface HeartbeatEntry {
  name: string
  config: HeartbeatConfig
  timer: NodeJS.Timeout
  tick: number
  active: boolean
}

// =============================================================================
// HEARTBEAT SERVICE
// =============================================================================

export class HeartbeatService {
  private readonly heartbeats = new Map<string, HeartbeatEntry>()
  private readonly logger = getRootLogger().child({ component: 'HeartbeatService' })

  /**
   * Register a named heartbeat.
   * Replaces any existing heartbeat with the same name.
   */
  register(name: string, config: HeartbeatConfig): void {
    this.unregister(name)

    const entry: HeartbeatEntry = {
      name,
      config,
      timer: setInterval(async () => {
        entry.tick++
        try {
          await config.handler(name, entry.tick)
        } catch (err) {
          this.logger.error({
            heartbeat: name,
            tick: entry.tick,
            error: err instanceof Error ? err.message : String(err)
          }, 'Heartbeat handler error')
        }
      }, config.intervalMs),
      tick: 0,
      active: true
    }

    this.heartbeats.set(name, entry)

    if (config.runImmediately) {
      entry.tick++
      config.handler(name, entry.tick).catch((err) => {
        this.logger.error({
          heartbeat: name,
          error: err instanceof Error ? err.message : String(err)
        }, 'Heartbeat immediate run error')
      })
    }

    this.logger.info({ heartbeat: name, intervalMs: config.intervalMs }, 'Heartbeat registered')
  }

  /**
   * Unregister and stop a heartbeat.
   */
  unregister(name: string): boolean {
    const entry = this.heartbeats.get(name)
    if (!entry) return false

    clearInterval(entry.timer)
    entry.active = false
    this.heartbeats.delete(name)
    this.logger.info({ heartbeat: name }, 'Heartbeat unregistered')
    return true
  }

  /**
   * Manually trigger a heartbeat immediately (outside the normal interval).
   */
  async trigger(name: string): Promise<void> {
    const entry = this.heartbeats.get(name)
    if (!entry) throw new Error(`Heartbeat '${name}' not found`)

    entry.tick++
    await entry.config.handler(name, entry.tick)
  }

  /**
   * Get status of a registered heartbeat.
   */
  getStatus(name: string): { active: boolean; tick: number; intervalMs: number } | null {
    const entry = this.heartbeats.get(name)
    if (!entry) return null
    return { active: entry.active, tick: entry.tick, intervalMs: entry.config.intervalMs }
  }

  /**
   * List all registered heartbeat names.
   */
  listNames(): string[] {
    return Array.from(this.heartbeats.keys())
  }

  /**
   * Stop all heartbeats.
   */
  stopAll(): void {
    for (const name of Array.from(this.heartbeats.keys())) {
      this.unregister(name)
    }
    this.logger.info('All heartbeats stopped')
  }
}

// Singleton instance
let _instance: HeartbeatService | null = null

export function getHeartbeatService(): HeartbeatService {
  if (!_instance) {
    _instance = new HeartbeatService()
  }
  return _instance
}
