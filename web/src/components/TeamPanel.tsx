import { useState, useEffect, useCallback, useMemo } from 'react'
import { useStore } from '../store'
import type { SwarmAgent, SwarmTask, SwarmStats, SwarmVisualization } from '../types'

// =============================================================================
// Mock Data (Replace with API calls when backend endpoints are ready)
// =============================================================================

const MOCK_AGENTS: SwarmAgent[] = [
  {
    id: 'sup-1',
    name: 'Project Lead',
    role: 'supervisor',
    supervisorId: null,
    subordinateIds: ['spec-1', 'spec-2', 'worker-1'],
    status: 'idle',
    tasksCompleted: 12,
    lastActiveAt: new Date().toISOString()
  },
  {
    id: 'spec-1',
    name: 'Code Specialist',
    role: 'specialist',
    specialty: 'code',
    supervisorId: 'sup-1',
    subordinateIds: [],
    status: 'processing',
    tasksCompleted: 8,
    lastActiveAt: new Date().toISOString()
  },
  {
    id: 'spec-2',
    name: 'Research Specialist',
    role: 'specialist',
    specialty: 'research',
    supervisorId: 'sup-1',
    subordinateIds: [],
    status: 'idle',
    tasksCompleted: 5,
    lastActiveAt: new Date().toISOString()
  },
  {
    id: 'worker-1',
    name: 'Worker Agent',
    role: 'worker',
    supervisorId: 'sup-1',
    subordinateIds: [],
    status: 'idle',
    tasksCompleted: 15,
    lastActiveAt: new Date().toISOString()
  }
]

const MOCK_TASKS: SwarmTask[] = [
  {
    id: 'task-1',
    content: 'Analyze codebase architecture',
    pattern: 'chain',
    status: 'completed',
    assignedAgents: ['sup-1', 'spec-1'],
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    completedAt: new Date(Date.now() - 1800000).toISOString()
  },
  {
    id: 'task-2',
    content: 'Research best practices for memory systems',
    pattern: 'fan_out',
    status: 'running',
    assignedAgents: ['spec-2', 'worker-1'],
    createdAt: new Date(Date.now() - 600000).toISOString()
  }
]

// =============================================================================
// Sub-Components
// =============================================================================

function StatusBadge({ status }: { status: SwarmAgent['status'] }) {
  const colors = {
    idle: 'bg-green-500/20 text-green-400 border-green-500/30',
    processing: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
    error: 'bg-red-500/20 text-red-400 border-red-500/30'
  }

  return (
    <span className={`px-2 py-0.5 text-xs rounded-full border ${colors[status]}`}>
      {status === 'processing' && (
        <span className="inline-block w-1.5 h-1.5 bg-yellow-400 rounded-full mr-1 animate-pulse" />
      )}
      {status}
    </span>
  )
}

function RoleBadge({ role, specialty }: { role: SwarmAgent['role']; specialty?: string }) {
  const colors = {
    supervisor: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    worker: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
    specialist: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
  }

  return (
    <span className={`px-2 py-0.5 text-xs rounded-full border ${colors[role]}`}>
      {role}
      {specialty && ` (${specialty})`}
    </span>
  )
}

function PatternBadge({ pattern }: { pattern: SwarmTask['pattern'] }) {
  const labels = {
    chain: 'Chain',
    fan_out: 'Fan Out',
    supervised: 'Supervised',
    consensus: 'Consensus'
  }

  const colors = {
    chain: 'bg-indigo-500/20 text-indigo-400',
    fan_out: 'bg-pink-500/20 text-pink-400',
    supervised: 'bg-orange-500/20 text-orange-400',
    consensus: 'bg-teal-500/20 text-teal-400'
  }

  return (
    <span className={`px-2 py-0.5 text-xs rounded-full ${colors[pattern]}`}>
      {labels[pattern]}
    </span>
  )
}

function TaskStatusBadge({ status }: { status: SwarmTask['status'] }) {
  const colors = {
    pending: 'bg-gray-500/20 text-gray-400',
    running: 'bg-yellow-500/20 text-yellow-400',
    completed: 'bg-green-500/20 text-green-400',
    failed: 'bg-red-500/20 text-red-400'
  }

  return (
    <span className={`px-2 py-0.5 text-xs rounded-full ${colors[status]}`}>
      {status}
    </span>
  )
}

// =============================================================================
// Agent Card
// =============================================================================

function AgentCard({
  agent,
  subordinates,
  isExpanded,
  onToggle
}: {
  agent: SwarmAgent
  subordinates: SwarmAgent[]
  isExpanded: boolean
  onToggle: () => void
}) {
  const hasSubordinates = subordinates.length > 0

  return (
    <div className="bg-gray-800/50 rounded-xl border border-gray-700/50 overflow-hidden">
      <div
        className={`p-4 ${hasSubordinates ? 'cursor-pointer hover:bg-gray-800/80' : ''}`}
        onClick={hasSubordinates ? onToggle : undefined}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            {/* Agent Avatar */}
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold ${
                agent.role === 'supervisor'
                  ? 'bg-purple-600/30 text-purple-400'
                  : agent.role === 'specialist'
                  ? 'bg-cyan-600/30 text-cyan-400'
                  : 'bg-blue-600/30 text-blue-400'
              }`}
            >
              {agent.name.charAt(0).toUpperCase()}
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-medium text-gray-200">{agent.name}</h3>
                {hasSubordinates && (
                  <span className="text-xs text-gray-500">
                    ({subordinates.length} subordinate{subordinates.length !== 1 ? 's' : ''})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <RoleBadge role={agent.role} specialty={agent.specialty} />
                <StatusBadge status={agent.status} />
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs text-gray-500">Tasks completed</div>
            <div className="text-lg font-semibold text-gray-300">{agent.tasksCompleted}</div>
          </div>
        </div>

        {hasSubordinates && (
          <div className="mt-2 flex items-center text-xs text-gray-500">
            <svg
              className={`w-4 h-4 mr-1 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            {isExpanded ? 'Hide' : 'Show'} team
          </div>
        )}
      </div>

      {/* Subordinates */}
      {isExpanded && subordinates.length > 0 && (
        <div className="border-t border-gray-700/50 bg-gray-900/50 p-3 space-y-2">
          {subordinates.map((sub) => (
            <div
              key={sub.id}
              className="flex items-center justify-between p-2 rounded-lg bg-gray-800/30"
            >
              <div className="flex items-center gap-2">
                <div
                  className={`w-6 h-6 rounded flex items-center justify-center text-xs font-bold ${
                    sub.role === 'specialist'
                      ? 'bg-cyan-600/30 text-cyan-400'
                      : 'bg-blue-600/30 text-blue-400'
                  }`}
                >
                  {sub.name.charAt(0)}
                </div>
                <span className="text-sm text-gray-300">{sub.name}</span>
                <RoleBadge role={sub.role} specialty={sub.specialty} />
              </div>
              <StatusBadge status={sub.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// Hierarchy Visualization
// =============================================================================

function HierarchyVisualization({ agents }: { agents: SwarmAgent[] }) {
  const rootAgents = agents.filter((a) => a.supervisorId === null)

  const getSubordinates = useCallback(
    (agentId: string) => agents.filter((a) => a.supervisorId === agentId),
    [agents]
  )

  const [expanded, setExpanded] = useState<Set<string>>(new Set(rootAgents.map((a) => a.id)))

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  if (agents.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        <svg
          className="w-12 h-12 mx-auto mb-3 opacity-50"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
          />
        </svg>
        <p>No agents in the swarm</p>
        <p className="text-xs mt-1">Spawn agents to see them here</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {rootAgents.map((agent) => (
        <AgentCard
          key={agent.id}
          agent={agent}
          subordinates={getSubordinates(agent.id)}
          isExpanded={expanded.has(agent.id)}
          onToggle={() => toggleExpand(agent.id)}
        />
      ))}
    </div>
  )
}

// =============================================================================
// Tasks Panel
// =============================================================================

function TasksPanel({ tasks, agents }: { tasks: SwarmTask[]; agents: SwarmAgent[] }) {
  const getAgentName = (id: string) => agents.find((a) => a.id === id)?.name ?? id

  if (tasks.length === 0) {
    return (
      <div className="text-center py-8 text-gray-500">
        <p>No tasks yet</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {tasks.map((task) => (
        <div
          key={task.id}
          className="bg-gray-800/50 rounded-xl border border-gray-700/50 p-4"
        >
          <div className="flex items-start justify-between mb-2">
            <div className="flex items-center gap-2">
              <PatternBadge pattern={task.pattern} />
              <TaskStatusBadge status={task.status} />
            </div>
            <span className="text-xs text-gray-500">
              {new Date(task.createdAt).toLocaleTimeString()}
            </span>
          </div>

          <p className="text-sm text-gray-300 mb-3">{task.content}</p>

          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-xs text-gray-500">Agents:</span>
            {task.assignedAgents.map((agentId) => (
              <span
                key={agentId}
                className="px-2 py-0.5 text-xs rounded bg-gray-700 text-gray-300"
              >
                {getAgentName(agentId)}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// =============================================================================
// Stats Panel
// =============================================================================

function StatsPanel({ stats }: { stats: SwarmStats }) {
  const statItems = [
    { label: 'Total Agents', value: stats.totalAgents, color: 'text-blue-400' },
    { label: 'Supervisors', value: stats.supervisors, color: 'text-purple-400' },
    { label: 'Specialists', value: stats.specialists, color: 'text-cyan-400' },
    { label: 'Workers', value: stats.workers, color: 'text-green-400' },
    { label: 'Active Tasks', value: stats.activeTasks, color: 'text-yellow-400' },
    { label: 'Completed', value: stats.completedTasks, color: 'text-gray-400' },
  ]

  return (
    <div className="grid grid-cols-3 gap-3">
      {statItems.map((item) => (
        <div
          key={item.label}
          className="bg-gray-800/50 rounded-lg p-3 border border-gray-700/50"
        >
          <div className={`text-2xl font-bold ${item.color}`}>{item.value}</div>
          <div className="text-xs text-gray-500">{item.label}</div>
        </div>
      ))}
    </div>
  )
}

// =============================================================================
// Main TeamPanel
// =============================================================================

export function TeamPanel() {
  const { settings } = useStore()
  const [activeTab, setActiveTab] = useState<'hierarchy' | 'tasks'>('hierarchy')
  const [agents, setAgents] = useState<SwarmAgent[]>(MOCK_AGENTS)
  const [tasks, setTasks] = useState<SwarmTask[]>(MOCK_TASKS)

  // Calculate stats
  const stats = useMemo<SwarmStats>(() => ({
    totalAgents: agents.length,
    supervisors: agents.filter((a) => a.role === 'supervisor').length,
    workers: agents.filter((a) => a.role === 'worker').length,
    specialists: agents.filter((a) => a.role === 'specialist').length,
    activeTasks: tasks.filter((t) => t.status === 'running').length,
    completedTasks: tasks.filter((t) => t.status === 'completed').length,
    totalTokensUsed: 0
  }), [agents, tasks])

  // Poll for updates (when API is ready)
  useEffect(() => {
    const fetchSwarmData = async () => {
      try {
        // TODO: Replace with actual API calls
        // const response = await fetch(`${settings.baseUrl}/api/swarm/visualization`)
        // const data = await response.json()
        // setAgents(data.agents)
        // setTasks(data.tasks)
      } catch {
        // Use mock data on error
      }
    }

    fetchSwarmData()
    const interval = setInterval(fetchSwarmData, 5000)
    return () => clearInterval(interval)
  }, [settings.baseUrl])

  return (
    <div className="h-full flex flex-col bg-gray-900">
      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-800">
        <h2 className="text-lg font-semibold text-gray-100">Agent Swarm</h2>
        <p className="text-sm text-gray-500">Monitor and visualize your agent team</p>
      </div>

      {/* Stats */}
      <div className="px-6 py-4 border-b border-gray-800">
        <StatsPanel stats={stats} />
      </div>

      {/* Tabs */}
      <div className="px-6 pt-4 border-b border-gray-800">
        <div className="flex gap-4">
          <button
            onClick={() => setActiveTab('hierarchy')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'hierarchy'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-300'
            }`}
          >
            Hierarchy
          </button>
          <button
            onClick={() => setActiveTab('tasks')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'tasks'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-300'
            }`}
          >
            Tasks ({tasks.length})
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {activeTab === 'hierarchy' ? (
          <HierarchyVisualization agents={agents} />
        ) : (
          <TasksPanel tasks={tasks} agents={agents} />
        )}
      </div>
    </div>
  )
}
