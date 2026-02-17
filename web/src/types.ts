export interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: Date
  isStreaming?: boolean
}

export interface AgentStatus {
  status: 'idle' | 'thinking' | 'executing' | 'error'
  uptime: number
  version: string
}

export interface MemoryEntry {
  id: string
  type: string
  content: string
  metadata: Record<string, unknown>
}

// =============================================================================
// Swarm/Team Types
// =============================================================================

export type SwarmRole = 'supervisor' | 'worker' | 'specialist'

export interface SwarmAgent {
  id: string
  name: string
  role: SwarmRole
  specialty?: string
  supervisorId: string | null
  subordinateIds: string[]
  status: 'idle' | 'processing' | 'error'
  tasksCompleted: number
  lastActiveAt: string
}

export interface SwarmTask {
  id: string
  content: string
  pattern: 'chain' | 'fan_out' | 'supervised' | 'consensus'
  status: 'pending' | 'running' | 'completed' | 'failed'
  assignedAgents: string[]
  createdAt: string
  completedAt?: string
}

export interface SwarmConnection {
  from: string
  to: string
  type: 'hierarchy' | 'message'
}

export interface SwarmVisualization {
  agents: SwarmAgent[]
  tasks: SwarmTask[]
  connections: SwarmConnection[]
}

export interface SwarmStats {
  totalAgents: number
  supervisors: number
  workers: number
  specialists: number
  activeTasks: number
  completedTasks: number
  totalTokensUsed: number
}

export type PanelType = 'chat' | 'memory' | 'settings' | 'team'
