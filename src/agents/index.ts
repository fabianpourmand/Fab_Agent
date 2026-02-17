/**
 * Agents Module
 *
 * Exports all agent components:
 *   - AgentOrchestrator: full agentic loop with tool calling
 *   - AgentPool: manages multiple agents (persistent + ephemeral)
 */

export {
  AgentOrchestrator,
  createOrchestrator,
} from './orchestrator.js'

export type {
  OrchestratorConfig,
} from './orchestrator.js'

export {
  AgentPool,
  createAgentPool,
} from './agent-pool.js'

export type {
  PooledAgent,
  SpawnConfig,
  BackgroundTask,
} from './agent-pool.js'
