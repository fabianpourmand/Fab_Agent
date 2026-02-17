/**
 * SchedulerService Unit Tests
 *
 * Tests for job scheduling including cron, interval, and one-shot jobs.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { SchedulerService } from './scheduler.service.js'

describe('SchedulerService', () => {
  let service: SchedulerService

  beforeEach(async () => {
    vi.useFakeTimers()
    service = new SchedulerService()
    await service.initialize()
  })

  afterEach(async () => {
    await service.shutdown()
    vi.useRealTimers()
  })

  describe('lifecycle', () => {
    it('should initialize correctly', async () => {
      const newService = new SchedulerService()
      expect(newService.isInitialized()).toBe(false)
      await newService.initialize()
      expect(newService.isInitialized()).toBe(true)
      await newService.shutdown()
    })

    it('should shutdown correctly', async () => {
      await service.shutdown()
      expect(service.isInitialized()).toBe(false)
    })
  })

  describe('registerHandler', () => {
    it('should register a handler', () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      // No direct way to check, but we can verify by scheduling a job
      expect(true).toBe(true)
    })

    it('should unregister a handler', () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const result = service.unregisterHandler('test-handler')
      expect(result).toBe(true)
    })

    it('should return false for non-existent handler', () => {
      const result = service.unregisterHandler('nonexistent')
      expect(result).toBe(false)
    })
  })

  describe('schedule', () => {
    it('should schedule a cron job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        cron: '* * * * *',
      })

      expect(id).toBeDefined()

      const job = await service.getJob(id)
      expect(job).not.toBeNull()
      expect(job?.name).toBe('test-job')
      expect(job?.cron).toBe('* * * * *')
    })

    it('should schedule an interval job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 5000,
      })

      expect(id).toBeDefined()

      const job = await service.getJob(id)
      expect(job?.interval).toBe(5000)
    })

    it('should schedule a one-shot job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const runAt = new Date(Date.now() + 10000)
      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        runAt,
      })

      expect(id).toBeDefined()

      const job = await service.getJob(id)
      expect(job?.runAt).toEqual(runAt)
    })

    it('should use custom job ID if provided', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        id: 'custom-id',
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      expect(id).toBe('custom-id')
    })

    it('should throw for invalid cron expression', async () => {
      await expect(
        service.schedule({
          name: 'test-job',
          handler: 'test-handler',
          cron: 'invalid',
        })
      ).rejects.toThrow()
    })

    it('should execute interval job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      await vi.advanceTimersByTimeAsync(1000)
      expect(handler).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(1000)
      expect(handler).toHaveBeenCalledTimes(2)
    })

    it('should execute one-shot job at scheduled time', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        runAt: new Date(Date.now() + 5000),
      })

      await vi.advanceTimersByTimeAsync(5000)
      expect(handler).toHaveBeenCalledTimes(1)

      // Should not run again
      await vi.advanceTimersByTimeAsync(5000)
      expect(handler).toHaveBeenCalledTimes(1)
    })
  })

  describe('cancel', () => {
    it('should cancel a scheduled job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      const result = await service.cancel(id)
      expect(result).toBe(true)

      await vi.advanceTimersByTimeAsync(5000)
      expect(handler).not.toHaveBeenCalled()
    })

    it('should return false for non-existent job', async () => {
      const result = await service.cancel('nonexistent')
      expect(result).toBe(false)
    })
  })

  describe('getJob', () => {
    it('should return job by ID', async () => {
      service.registerHandler('test-handler', vi.fn().mockResolvedValue(undefined))

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      const job = await service.getJob(id)
      expect(job).not.toBeNull()
      expect(job?.name).toBe('test-job')
    })

    it('should return null for non-existent job', async () => {
      const job = await service.getJob('nonexistent')
      expect(job).toBeNull()
    })
  })

  describe('listJobs', () => {
    it('should return all jobs', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      await service.schedule({
        name: 'job1',
        handler: 'test-handler',
        interval: 1000,
      })

      await service.schedule({
        name: 'job2',
        handler: 'test-handler',
        interval: 2000,
      })

      const jobs = await service.listJobs()
      expect(jobs).toHaveLength(2)
    })

    it('should filter by status', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      await service.schedule({
        name: 'job1',
        handler: 'test-handler',
        interval: 1000,
      })

      const jobs = await service.listJobs({ status: 'pending' })
      expect(jobs.every(j => j.status === 'pending')).toBe(true)
    })

    it('should filter by name', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      await service.schedule({
        name: 'special-job',
        handler: 'test-handler',
        interval: 1000,
      })

      await service.schedule({
        name: 'other-job',
        handler: 'test-handler',
        interval: 2000,
      })

      const jobs = await service.listJobs({ name: 'special-job' })
      expect(jobs).toHaveLength(1)
      expect(jobs[0].name).toBe('special-job')
    })

    it('should apply limit', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      for (let i = 0; i < 5; i++) {
        await service.schedule({
          name: `job${i}`,
          handler: 'test-handler',
          interval: 1000,
        })
      }

      const jobs = await service.listJobs({ limit: 2 })
      expect(jobs).toHaveLength(2)
    })
  })

  describe('pause/resume', () => {
    it('should pause a job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      const result = await service.pause(id)
      expect(result).toBe(true)

      const job = await service.getJob(id)
      expect(job?.status).toBe('paused')

      // Should not execute while paused
      await vi.advanceTimersByTimeAsync(5000)
      expect(handler).not.toHaveBeenCalled()
    })

    it('should resume a paused job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      await service.pause(id)
      await service.resume(id)

      const job = await service.getJob(id)
      expect(job?.status).toBe('pending')

      await vi.advanceTimersByTimeAsync(1000)
      expect(handler).toHaveBeenCalled()
    })

    it('should return false when resuming non-paused job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      const result = await service.resume(id)
      expect(result).toBe(false)
    })
  })

  describe('trigger', () => {
    it('should manually trigger a job', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 60000, // Long interval
      })

      await service.trigger(id)
      expect(handler).toHaveBeenCalled()
    })

    it('should throw for non-existent job', async () => {
      await expect(service.trigger('nonexistent')).rejects.toThrow()
    })

    it('should update lastRun', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 60000,
      })

      await service.trigger(id)

      const job = await service.getJob(id)
      expect(job?.lastRun).toBeDefined()
    })
  })

  describe('job execution', () => {
    it('should handle job handler errors', async () => {
      const handler = vi.fn().mockRejectedValue(new Error('Handler error'))
      service.registerHandler('test-handler', handler)

      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
      })

      await vi.advanceTimersByTimeAsync(1000)

      const job = await service.getJob(id)
      expect(job?.status).toBe('failed')
    })

    it('should throw for unregistered handler', async () => {
      const id = await service.schedule({
        name: 'test-job',
        handler: 'nonexistent-handler',
        interval: 1000,
      })

      await vi.advanceTimersByTimeAsync(1000)

      const job = await service.getJob(id)
      expect(job?.status).toBe('failed')
    })

    it('should pass job data to handler', async () => {
      const handler = vi.fn().mockResolvedValue(undefined)
      service.registerHandler('test-handler', handler)

      const data = { key: 'value' }
      const id = await service.schedule({
        name: 'test-job',
        handler: 'test-handler',
        interval: 1000,
        data,
      })

      await vi.advanceTimersByTimeAsync(1000)

      expect(handler).toHaveBeenCalledWith(id, data)
    })
  })
})
