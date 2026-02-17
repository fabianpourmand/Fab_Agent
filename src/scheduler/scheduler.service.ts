/**
 * Scheduler Service
 *
 * Implements the container's IScheduler interface.
 * Supports three job types:
 *   1. Cron   — standard 5-field cron expression
 *   2. Interval — fixed millisecond interval
 *   3. Once   — run at a specific Date
 *
 * Jobs are stored in-memory. Handlers are registered by name string
 * so they survive serialisation.
 */

import { randomUUID } from 'crypto'
import {
  IScheduler,
  ScheduledJob as ContainerScheduledJob,
  JobFilter
} from '../core/container.js'
import { parseCron, nextCronDate } from './cron.engine.js'
import { SchedulerError } from '../core/errors/index.js'
import { getRootLogger } from '../observability/logger.js'

// =============================================================================
// INTERNAL JOB STATE
// =============================================================================

interface InternalJob {
  /** Public job data */
  job: ContainerScheduledJob
  /** Node timer handle */
  timer?: NodeJS.Timeout | NodeJS.Timer
  /** Whether the job is currently executing */
  running: boolean
}

/** Handler function type */
export type JobHandlerFn = (jobId: string, data: unknown) => Promise<void>

// =============================================================================
// SCHEDULER SERVICE
// =============================================================================

export class SchedulerService implements IScheduler {
  readonly id = 'scheduler'
  readonly name = 'SchedulerService'

  private readonly jobs = new Map<string, InternalJob>()
  private readonly handlers = new Map<string, JobHandlerFn>()
  private readonly logger = getRootLogger().child({ component: 'SchedulerService' })
  private _initialized = false

  // ===========================================================================
  // ILifecycle
  // ===========================================================================

  async initialize(): Promise<void> {
    this._initialized = true
    this.logger.info('SchedulerService initialized')
  }

  async shutdown(): Promise<void> {
    for (const id of Array.from(this.jobs.keys())) {
      this.clearTimer(id)
    }
    this.jobs.clear()
    this._initialized = false
    this.logger.info('SchedulerService shut down')
  }

  isInitialized(): boolean {
    return this._initialized
  }

  // ===========================================================================
  // Handler Registration
  // ===========================================================================

  /**
   * Register a handler function by name.
   * Jobs reference handlers by this name string.
   */
  registerHandler(name: string, fn: JobHandlerFn): void {
    this.handlers.set(name, fn)
    this.logger.info({ handler: name }, 'Job handler registered')
  }

  unregisterHandler(name: string): boolean {
    return this.handlers.delete(name)
  }

  // ===========================================================================
  // IScheduler
  // ===========================================================================

  async schedule(job: ContainerScheduledJob): Promise<string> {
    const id = job.id ?? randomUUID()
    const normalized: ContainerScheduledJob = {
      ...job,
      id,
      status: 'pending',
      lastRun: job.lastRun,
      nextRun: undefined
    }

    // Validate cron if provided
    if (normalized.cron) {
      parseCron(normalized.cron) // throws SchedulerError on invalid expression
    }

    const internal: InternalJob = { job: normalized, running: false }
    this.jobs.set(id, internal)

    this.scheduleNext(id)
    this.logger.info({ jobId: id, name: normalized.name }, 'Job scheduled')
    return id
  }

  async cancel(jobId: string): Promise<boolean> {
    const internal = this.jobs.get(jobId)
    if (!internal) return false

    this.clearTimer(jobId)
    internal.job.status = 'completed'
    this.jobs.delete(jobId)
    this.logger.info({ jobId }, 'Job cancelled')
    return true
  }

  async getJob(jobId: string): Promise<ContainerScheduledJob | null> {
    return this.jobs.get(jobId)?.job ?? null
  }

  async listJobs(filter?: JobFilter): Promise<ContainerScheduledJob[]> {
    let jobs = Array.from(this.jobs.values()).map((i) => i.job)

    if (filter?.status) {
      jobs = jobs.filter((j) => j.status === filter.status)
    }
    if (filter?.name) {
      jobs = jobs.filter((j) => j.name === filter.name)
    }
    if (filter?.limit) {
      jobs = jobs.slice(0, filter.limit)
    }

    return jobs
  }

  async pause(jobId: string): Promise<boolean> {
    const internal = this.jobs.get(jobId)
    if (!internal) return false

    this.clearTimer(jobId)
    internal.job.status = 'paused'
    this.logger.info({ jobId }, 'Job paused')
    return true
  }

  async resume(jobId: string): Promise<boolean> {
    const internal = this.jobs.get(jobId)
    if (!internal) return false
    if (internal.job.status !== 'paused') return false

    internal.job.status = 'pending'
    this.scheduleNext(jobId)
    this.logger.info({ jobId }, 'Job resumed')
    return true
  }

  // ===========================================================================
  // Trigger (manual run)
  // ===========================================================================

  async trigger(jobId: string): Promise<void> {
    const internal = this.jobs.get(jobId)
    if (!internal) throw SchedulerError.jobNotFound(jobId)

    await this.executeJob(jobId)
  }

  // ===========================================================================
  // Scheduling Logic
  // ===========================================================================

  private scheduleNext(jobId: string): void {
    const internal = this.jobs.get(jobId)
    if (!internal) return

    const { job } = internal
    if (job.status === 'paused' || job.status === 'completed' || job.status === 'failed') return

    // --- One-shot (runAt) ---
    if (job.runAt) {
      const delay = job.runAt.getTime() - Date.now()
      if (delay <= 0) {
        // Already past — run immediately
        setImmediate(() => this.executeJob(jobId))
        return
      }
      job.nextRun = job.runAt
      internal.timer = setTimeout(() => this.executeJob(jobId), delay)
      return
    }

    // --- Fixed interval ---
    if (job.interval && job.interval > 0) {
      job.nextRun = new Date(Date.now() + job.interval)
      internal.timer = setTimeout(() => this.executeJob(jobId), job.interval)
      return
    }

    // --- Cron ---
    if (job.cron) {
      try {
        const parsed = parseCron(job.cron)
        const next = nextCronDate(parsed)
        if (!next) {
          this.logger.warn({ jobId, cron: job.cron }, 'Cron has no future dates')
          return
        }
        job.nextRun = next
        const delay = next.getTime() - Date.now()
        internal.timer = setTimeout(() => this.executeJob(jobId), delay)
      } catch (err) {
        this.logger.error({
          jobId,
          error: err instanceof Error ? err.message : String(err)
        }, 'Failed to compute next cron date')
      }
    }
  }

  private async executeJob(jobId: string): Promise<void> {
    const internal = this.jobs.get(jobId)
    if (!internal) return
    if (internal.running) return

    const { job } = internal
    internal.running = true
    job.status = 'running'
    job.lastRun = new Date()

    this.logger.info({ jobId, handler: job.handler }, 'Executing job')

    try {
      const handlerFn = this.handlers.get(job.handler)
      if (!handlerFn) {
        throw new Error(`Handler '${job.handler}' not registered`)
      }
      await handlerFn(jobId, job.data)

      job.status = job.runAt ? 'completed' : 'pending'
      this.logger.info({ jobId }, 'Job executed successfully')
    } catch (err) {
      job.status = 'failed'
      this.logger.error({
        jobId,
        error: err instanceof Error ? err.message : String(err)
      }, 'Job execution failed')
    } finally {
      internal.running = false
    }

    // Reschedule recurring jobs
    if (job.cron || job.interval) {
      this.scheduleNext(jobId)
    }
  }

  private clearTimer(jobId: string): void {
    const internal = this.jobs.get(jobId)
    if (!internal?.timer) return

    clearTimeout(internal.timer as NodeJS.Timeout)
    clearInterval(internal.timer as NodeJS.Timeout)
    internal.timer = undefined
  }
}
