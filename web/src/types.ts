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

export type PanelType = 'chat' | 'memory' | 'settings'
