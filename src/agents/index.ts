/**
 * Agents Module
 *
 * Exports all agent components:
 *   - AgentOrchestrator: full agentic loop with tool calling
 *   - AgentPool: manages multiple agents (persistent + ephemeral)
 *   - SwarmManager: multi-agent coordination with hierarchies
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

// Swarm System (Multi-agent coordination)
export {
  SwarmManager,
  createSwarmManager,
  SwarmRole,
  ExecutionPattern,
} from './swarm.js'

export type {
  SwarmAgentConfig,
  SwarmAgent,
  SwarmTask,
  SwarmTaskResult,
  SwarmStats,
  SwarmEvents,
} from './swarm.js'
