/**
 * Cron Engine
 *
 * Lightweight cron expression parser and scheduler.
 * Supports standard 5-field cron syntax:
 *   minute (0-59) hour (0-23) dom (1-31) month (1-12) dow (0-6, 0=Sun)
 *
 * Supported field syntax:
 *   *        - all values
 *   n        - specific value
 *   n-m      - range
 *   *\/n      - step from 0
 *   n-m\/s    - range with step
 *   a,b,c    - list
 */

import { SchedulerError } from '../core/errors/index.js'

// =============================================================================
// FIELD BOUNDS
// =============================================================================

interface FieldBounds {
  min: number
  max: number
  name: string
}

const FIELD_BOUNDS: FieldBounds[] = [
  { min: 0, max: 59, name: 'minute' },
  { min: 0, max: 23, name: 'hour' },
  { min: 1, max: 31, name: 'day-of-month' },
  { min: 1, max: 12, name: 'month' },
  { min: 0, max: 6, name: 'day-of-week' }
]

// Named month and weekday aliases
const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
}

const DOW_NAMES: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6
}

// =============================================================================
// PARSED CRON
// =============================================================================

export interface ParsedCron {
  expression: string
  minutes: Set<number>
  hours: Set<number>
  daysOfMonth: Set<number>
  months: Set<number>
  daysOfWeek: Set<number>
  /** true if dom field is a wildcard (any dom matched by dow) */
  domIsWild: boolean
  /** true if dow field is a wildcard (any dow matched by dom) */
  dowIsWild: boolean
}

// =============================================================================
// PARSER HELPERS
// =============================================================================

function resolveAlias(value: string, aliases: Record<string, number>): string {
  const lower = value.toLowerCase()
  return aliases[lower] !== undefined ? String(aliases[lower]) : value
}

function parseNumber(str: string): number {
  const n = parseInt(str, 10)
  if (isNaN(n)) throw new Error(`Not a number: ${str}`)
  return n
}

function parseField(
  field: string,
  bounds: FieldBounds,
  aliases: Record<string, number> = {}
): Set<number> {
  const result = new Set<number>()

  // Handle comma-separated list
  const parts = field.split(',')
  for (const part of parts) {
    parsePart(part.trim(), bounds, aliases, result)
  }

  return result
}

function parsePart(
  part: string,
  bounds: FieldBounds,
  aliases: Record<string, number>,
  result: Set<number>
): void {
  // Wildcard
  if (part === '*') {
    for (let i = bounds.min; i <= bounds.max; i++) result.add(i)
    return
  }

  // Step: */n or n-m/s
  if (part.includes('/')) {
    const [rangePart, stepStr] = part.split('/')
    const step = parseNumber(stepStr)
    if (step < 1) throw new Error(`Step must be >= 1, got ${step}`)

    let start = bounds.min
    let end = bounds.max

    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [s, e] = rangePart.split('-')
        start = parseNumber(resolveAlias(s, aliases))
        end = parseNumber(resolveAlias(e, aliases))
      } else {
        start = parseNumber(resolveAlias(rangePart, aliases))
      }
    }

    for (let i = start; i <= end; i += step) {
      if (i >= bounds.min && i <= bounds.max) result.add(i)
    }
    return
  }

  // Range: n-m
  if (part.includes('-')) {
    const [startStr, endStr] = part.split('-')
    const start = parseNumber(resolveAlias(startStr, aliases))
    const end = parseNumber(resolveAlias(endStr, aliases))
    for (let i = start; i <= end; i++) {
      if (i >= bounds.min && i <= bounds.max) result.add(i)
    }
    return
  }

  // Single value
  const val = parseNumber(resolveAlias(part, aliases))
  if (val < bounds.min || val > bounds.max) {
    throw new Error(`Value ${val} out of range [${bounds.min}-${bounds.max}] for ${bounds.name}`)
  }
  result.add(val)
}

// =============================================================================
// PUBLIC API
// =============================================================================

/**
 * Parse a cron expression string into a ParsedCron structure.
 * Throws SchedulerError if the expression is invalid.
 */
export function parseCron(expression: string): ParsedCron {
  const trimmed = expression.trim()

  // Handle common macros
  const macros: Record<string, string> = {
    '@yearly':   '0 0 1 1 *',
    '@annually': '0 0 1 1 *',
    '@monthly':  '0 0 1 * *',
    '@weekly':   '0 0 * * 0',
    '@daily':    '0 0 * * *',
    '@midnight': '0 0 * * *',
    '@hourly':   '0 * * * *'
  }

  const resolved = macros[trimmed] ?? trimmed
  const fields = resolved.split(/\s+/)

  if (fields.length !== 5) {
    throw SchedulerError.invalidCron(expression, `Expected 5 fields, got ${fields.length}`)
  }

  try {
    const [minField, hourField, domField, monthField, dowField] = fields

    const minutes = parseField(minField, FIELD_BOUNDS[0])
    const hours = parseField(hourField, FIELD_BOUNDS[1])
    const daysOfMonth = parseField(domField, FIELD_BOUNDS[2])
    const months = parseField(monthField, FIELD_BOUNDS[3], MONTH_NAMES)
    const daysOfWeek = parseField(dowField, FIELD_BOUNDS[4], DOW_NAMES)

    return {
      expression,
      minutes,
      hours,
      daysOfMonth,
      months,
      daysOfWeek,
      domIsWild: domField === '*',
      dowIsWild: dowField === '*'
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    throw SchedulerError.invalidCron(expression, reason)
  }
}

/**
 * Compute the next Date at which a parsed cron expression fires,
 * strictly after `from` (defaults to now).
 *
 * Returns null if no next date exists within 4 years.
 */
export function nextCronDate(parsed: ParsedCron, from: Date = new Date()): Date | null {
  // Start one minute after `from`
  const start = new Date(from)
  start.setSeconds(0, 0)
  start.setMinutes(start.getMinutes() + 1)

  const limit = new Date(start)
  limit.setFullYear(limit.getFullYear() + 4)

  const current = new Date(start)

  while (current <= limit) {
    // Check month
    const month = current.getMonth() + 1 // 1-12
    if (!parsed.months.has(month)) {
      // Advance to first day of next valid month
      const nextMonth = findNext(parsed.months, month, 1, 12)
      if (nextMonth === null) {
        current.setFullYear(current.getFullYear() + 1, 0, 1)
        current.setHours(0, 0, 0, 0)
      } else if (nextMonth > month) {
        current.setMonth(nextMonth - 1, 1)
        current.setHours(0, 0, 0, 0)
      } else {
        current.setFullYear(current.getFullYear() + 1, nextMonth - 1, 1)
        current.setHours(0, 0, 0, 0)
      }
      continue
    }

    // Check day matching (dom/dow interaction)
    const dom = current.getDate()
    const dow = current.getDay() // 0-6

    const domMatch = parsed.domIsWild || parsed.daysOfMonth.has(dom)
    const dowMatch = parsed.dowIsWild || parsed.daysOfWeek.has(dow)

    // Both wild → match any day
    // Only one wild → match the non-wild field
    // Neither wild → match if either matches (Unix cron convention)
    const dayMatch = (parsed.domIsWild && parsed.dowIsWild)
      ? true
      : (parsed.domIsWild)
        ? dowMatch
        : (parsed.dowIsWild)
          ? domMatch
          : (domMatch || dowMatch)

    if (!dayMatch) {
      current.setDate(current.getDate() + 1)
      current.setHours(0, 0, 0, 0)
      continue
    }

    // Check hour
    const hour = current.getHours()
    if (!parsed.hours.has(hour)) {
      const nextHour = findNext(parsed.hours, hour, 0, 23)
      if (nextHour === null || nextHour < hour) {
        current.setDate(current.getDate() + 1)
        current.setHours(0, 0, 0, 0)
      } else {
        current.setHours(nextHour, 0, 0, 0)
      }
      continue
    }

    // Check minute
    const minute = current.getMinutes()
    if (!parsed.minutes.has(minute)) {
      const nextMin = findNext(parsed.minutes, minute, 0, 59)
      if (nextMin === null || nextMin < minute) {
        current.setHours(current.getHours() + 1, 0, 0, 0)
      } else {
        current.setMinutes(nextMin, 0, 0)
      }
      continue
    }

    return new Date(current)
  }

  return null
}

/**
 * Find the next value >= `current` in a sorted set within [min, max].
 * Returns null if no value >= current exists (meaning wrap-around needed).
 */
function findNext(set: Set<number>, current: number, _min: number, _max: number): number | null {
  const sorted = Array.from(set).sort((a, b) => a - b)
  for (const v of sorted) {
    if (v >= current) return v
  }
  return sorted.length > 0 ? sorted[0] : null
}

/**
 * Validate a cron expression. Returns true if valid, false otherwise.
 */
export function isValidCron(expression: string): boolean {
  try {
    parseCron(expression)
    return true
  } catch {
    return false
  }
}

/**
 * Human-readable description of a cron expression.
 */
export function describeCron(expression: string): string {
  const macros: Record<string, string> = {
    '@yearly':   'Once a year at midnight on January 1st',
    '@annually': 'Once a year at midnight on January 1st',
    '@monthly':  'Once a month at midnight on the 1st',
    '@weekly':   'Once a week at midnight on Sunday',
    '@daily':    'Every day at midnight',
    '@midnight': 'Every day at midnight',
    '@hourly':   'Every hour'
  }

  const trimmed = expression.trim()
  return macros[trimmed] ?? `Cron: ${expression}`
}
