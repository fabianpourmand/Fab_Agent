/**
 * Cron Engine Unit Tests
 *
 * Tests for cron expression parsing, validation, and next date calculation.
 */

import { describe, it, expect } from 'vitest'
import {
  parseCron,
  nextCronDate,
  isValidCron,
  describeCron,
} from './cron.engine.js'

describe('parseCron', () => {
  describe('basic parsing', () => {
    it('should parse simple cron expression', () => {
      const parsed = parseCron('0 0 * * *')
      expect(parsed.expression).toBe('0 0 * * *')
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.hours.has(0)).toBe(true)
      expect(parsed.daysOfMonth.size).toBe(31)
      expect(parsed.months.size).toBe(12)
      expect(parsed.daysOfWeek.size).toBe(7)
    })

    it('should parse specific values', () => {
      const parsed = parseCron('30 14 15 6 2')
      expect(parsed.minutes.has(30)).toBe(true)
      expect(parsed.hours.has(14)).toBe(true)
      expect(parsed.daysOfMonth.has(15)).toBe(true)
      expect(parsed.months.has(6)).toBe(true)
      expect(parsed.daysOfWeek.has(2)).toBe(true)
    })
  })

  describe('wildcards', () => {
    it('should parse wildcards for all fields', () => {
      const parsed = parseCron('* * * * *')
      expect(parsed.minutes.size).toBe(60)
      expect(parsed.hours.size).toBe(24)
      expect(parsed.daysOfMonth.size).toBe(31)
      expect(parsed.months.size).toBe(12)
      expect(parsed.daysOfWeek.size).toBe(7)
      expect(parsed.domIsWild).toBe(true)
      expect(parsed.dowIsWild).toBe(true)
    })
  })

  describe('ranges', () => {
    it('should parse range', () => {
      const parsed = parseCron('0-5 * * * *')
      expect(parsed.minutes.size).toBe(6)
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.minutes.has(5)).toBe(true)
      expect(parsed.minutes.has(6)).toBe(false)
    })

    it('should parse hour range', () => {
      const parsed = parseCron('0 9-17 * * *')
      expect(parsed.hours.size).toBe(9)
      expect(parsed.hours.has(9)).toBe(true)
      expect(parsed.hours.has(17)).toBe(true)
    })
  })

  describe('steps', () => {
    it('should parse step with wildcard', () => {
      const parsed = parseCron('*/15 * * * *')
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.minutes.has(15)).toBe(true)
      expect(parsed.minutes.has(30)).toBe(true)
      expect(parsed.minutes.has(45)).toBe(true)
      expect(parsed.minutes.has(10)).toBe(false)
    })

    it('should parse step with range', () => {
      const parsed = parseCron('0-30/10 * * * *')
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.minutes.has(10)).toBe(true)
      expect(parsed.minutes.has(20)).toBe(true)
      expect(parsed.minutes.has(30)).toBe(true)
      expect(parsed.minutes.has(40)).toBe(false)
    })

    it('should parse hour steps', () => {
      const parsed = parseCron('0 */2 * * *')
      expect(parsed.hours.has(0)).toBe(true)
      expect(parsed.hours.has(2)).toBe(true)
      expect(parsed.hours.has(22)).toBe(true)
      expect(parsed.hours.has(1)).toBe(false)
    })
  })

  describe('lists', () => {
    it('should parse comma-separated list', () => {
      const parsed = parseCron('0,15,30,45 * * * *')
      expect(parsed.minutes.size).toBe(4)
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.minutes.has(15)).toBe(true)
      expect(parsed.minutes.has(30)).toBe(true)
      expect(parsed.minutes.has(45)).toBe(true)
    })

    it('should parse list of day names', () => {
      const parsed = parseCron('0 0 * * mon,wed,fri')
      expect(parsed.daysOfWeek.has(1)).toBe(true) // Monday
      expect(parsed.daysOfWeek.has(3)).toBe(true) // Wednesday
      expect(parsed.daysOfWeek.has(5)).toBe(true) // Friday
    })
  })

  describe('named values', () => {
    it('should parse month names', () => {
      const parsed = parseCron('0 0 1 jan,jun,dec *')
      expect(parsed.months.has(1)).toBe(true)  // January
      expect(parsed.months.has(6)).toBe(true)  // June
      expect(parsed.months.has(12)).toBe(true) // December
    })

    it('should parse day of week names', () => {
      const parsed = parseCron('0 0 * * sun')
      expect(parsed.daysOfWeek.has(0)).toBe(true) // Sunday
    })
  })

  describe('macros', () => {
    it('should parse @yearly', () => {
      const parsed = parseCron('@yearly')
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.hours.has(0)).toBe(true)
      expect(parsed.daysOfMonth.has(1)).toBe(true)
      expect(parsed.months.has(1)).toBe(true)
    })

    it('should parse @monthly', () => {
      const parsed = parseCron('@monthly')
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.hours.has(0)).toBe(true)
      expect(parsed.daysOfMonth.has(1)).toBe(true)
    })

    it('should parse @weekly', () => {
      const parsed = parseCron('@weekly')
      expect(parsed.daysOfWeek.has(0)).toBe(true) // Sunday
    })

    it('should parse @daily', () => {
      const parsed = parseCron('@daily')
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.hours.has(0)).toBe(true)
    })

    it('should parse @hourly', () => {
      const parsed = parseCron('@hourly')
      expect(parsed.minutes.has(0)).toBe(true)
      expect(parsed.hours.size).toBe(24)
    })
  })

  describe('error handling', () => {
    it('should throw for invalid field count', () => {
      expect(() => parseCron('0 0 *')).toThrow()
      expect(() => parseCron('0 0 * * * *')).toThrow()
    })

    it('should throw for invalid values', () => {
      expect(() => parseCron('60 0 * * *')).toThrow() // minute > 59
      expect(() => parseCron('0 25 * * *')).toThrow() // hour > 23
    })

    it('should throw for invalid step', () => {
      expect(() => parseCron('*/0 * * * *')).toThrow() // step < 1
    })
  })
})

describe('nextCronDate', () => {
  it('should find next minute for * * * * *', () => {
    const parsed = parseCron('* * * * *')
    const from = new Date('2024-01-15T10:30:00Z')
    const next = nextCronDate(parsed, from)

    expect(next).not.toBeNull()
    expect(next!.getTime()).toBeGreaterThan(from.getTime())
    expect(next!.getMinutes()).toBe(31)
  })

  it('should find next occurrence for specific time', () => {
    const parsed = parseCron('0 9 * * *') // Every day at 9:00
    const from = new Date('2024-01-15T10:30:00Z') // After 9:00

    const next = nextCronDate(parsed, from)

    expect(next).not.toBeNull()
    // The next occurrence should be after the current time
    expect(next!.getTime()).toBeGreaterThan(from.getTime())
    expect(next!.getHours()).toBe(9)
    expect(next!.getMinutes()).toBe(0)
  })

  it('should find next occurrence for specific day of week', () => {
    const parsed = parseCron('0 0 * * 1') // Monday midnight
    const from = new Date('2024-01-15T00:00:00Z') // Monday

    const next = nextCronDate(parsed, from)

    expect(next).not.toBeNull()
    expect(next!.getDay()).toBe(1) // Monday
  })

  it('should find next occurrence for specific month', () => {
    const parsed = parseCron('0 0 1 6 *') // June 1st midnight
    const from = new Date('2024-01-15T00:00:00Z')

    const next = nextCronDate(parsed, from)

    expect(next).not.toBeNull()
    expect(next!.getMonth()).toBe(5) // June (0-indexed)
    expect(next!.getDate()).toBe(1)
  })

  it('should wrap to next year if needed', () => {
    const parsed = parseCron('0 0 1 1 *') // January 1st
    const from = new Date('2024-06-15T00:00:00Z')

    const next = nextCronDate(parsed, from)

    expect(next).not.toBeNull()
    expect(next!.getFullYear()).toBe(2025)
    expect(next!.getMonth()).toBe(0) // January
  })

  it('should return null if no future date within 4 years', () => {
    const parsed = parseCron('0 0 31 2 *') // Feb 31st (impossible)
    const from = new Date('2024-01-01T00:00:00Z')

    const next = nextCronDate(parsed, from)

    // Feb 31 never exists, so should return null
    expect(next).toBeNull()
  })

  it('should handle step expressions', () => {
    const parsed = parseCron('*/15 * * * *')
    const from = new Date('2024-01-15T10:02:00Z')

    const next = nextCronDate(parsed, from)

    expect(next).not.toBeNull()
    expect(next!.getMinutes()).toBe(15)
  })

  it('should handle day of month and day of week interaction', () => {
    // When both are specified (non-wildcard), either should match
    const parsed = parseCron('0 0 15 * 1') // 15th OR Monday
    const from = new Date('2024-01-10T00:00:00Z')

    const next = nextCronDate(parsed, from)

    expect(next).not.toBeNull()
    // Should be either a Monday or the 15th
    const isMonday = next!.getDay() === 1
    const is15th = next!.getDate() === 15
    expect(isMonday || is15th).toBe(true)
  })
})

describe('isValidCron', () => {
  it('should return true for valid expressions', () => {
    expect(isValidCron('* * * * *')).toBe(true)
    expect(isValidCron('0 0 * * *')).toBe(true)
    expect(isValidCron('*/15 9-17 * * mon-fri')).toBe(true)
    expect(isValidCron('@daily')).toBe(true)
  })

  it('should return false for invalid expressions', () => {
    expect(isValidCron('')).toBe(false)
    expect(isValidCron('invalid')).toBe(false)
    expect(isValidCron('0 0 *')).toBe(false) // Wrong field count
    expect(isValidCron('60 0 * * *')).toBe(false) // Invalid minute
  })
})

describe('describeCron', () => {
  it('should describe macros', () => {
    expect(describeCron('@daily')).toBe('Every day at midnight')
    expect(describeCron('@hourly')).toBe('Every hour')
    expect(describeCron('@weekly')).toBe('Once a week at midnight on Sunday')
    expect(describeCron('@monthly')).toBe('Once a month at midnight on the 1st')
    expect(describeCron('@yearly')).toBe('Once a year at midnight on January 1st')
  })

  it('should return generic description for non-macros', () => {
    const description = describeCron('0 9 * * *')
    expect(description).toContain('Cron:')
  })
})
