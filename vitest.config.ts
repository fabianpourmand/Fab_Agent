import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/**',
        'dist/**',
        '**/*.test.ts',
        '**/*.spec.ts',
        'vitest.config.ts',
        'vitest.setup.ts',
      ],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
    testTimeout: 10000,
    hookTimeout: 10000,
  },
  resolve: {
    alias: {
      '@core': resolve(__dirname, './src/core'),
      '@providers': resolve(__dirname, './src/providers'),
      '@channels': resolve(__dirname, './src/channels'),
      '@security': resolve(__dirname, './src/security'),
      '@memory': resolve(__dirname, './src/memory'),
      '@tools': resolve(__dirname, './src/tools'),
      '@agents': resolve(__dirname, './src/agents'),
      '@scheduler': resolve(__dirname, './src/scheduler'),
      '@identity': resolve(__dirname, './src/identity'),
      '@workspace': resolve(__dirname, './src/workspace'),
      '@plugins': resolve(__dirname, './src/plugins'),
      '@observability': resolve(__dirname, './src/observability'),
    },
  },
})
