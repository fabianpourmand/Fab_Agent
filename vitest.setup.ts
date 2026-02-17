/**
 * Vitest Global Setup File
 *
 * This file runs before each test file.
 * It imports reflect-metadata for tsyringe DI decorator support.
 */

import 'reflect-metadata'

// Global test utilities
// Extend expect with custom matchers if needed in the future

// Mock console methods in tests to reduce noise (optional)
// You can remove this if you want to see console output during tests
// vi.spyOn(console, 'log').mockImplementation(() => {})
// vi.spyOn(console, 'info').mockImplementation(() => {})
// vi.spyOn(console, 'warn').mockImplementation(() => {})
// vi.spyOn(console, 'error').mockImplementation(() => {})
