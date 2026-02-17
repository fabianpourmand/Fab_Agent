import { create } from 'zustand'
import type { Message, AgentStatus, PanelType } from './types'

interface Settings {
  baseUrl: string
  userId: string
}

interface AppState {
  messages: Message[]
  currentPanel: PanelType
  agentStatus: AgentStatus
  isConnected: boolean
  settings: Settings

  addMessage: (message: Message) => void
  updateLastMessage: (chunk: string, done?: boolean) => void
  setPanel: (panel: PanelType) => void
  setStatus: (status: AgentStatus) => void
  setConnected: (connected: boolean) => void
  clearMessages: () => void
  updateSettings: (settings: Partial<Settings>) => void
}

const defaultBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

const savedBaseUrl = localStorage.getItem('fab_agent_base_url') ?? defaultBaseUrl
const savedUserId = localStorage.getItem('fab_agent_user_id') ?? crypto.randomUUID()

if (!localStorage.getItem('fab_agent_user_id')) {
  localStorage.setItem('fab_agent_user_id', savedUserId)
}

export const useStore = create<AppState>((set) => ({
  messages: [],
  currentPanel: 'chat',
  agentStatus: {
    status: 'idle',
    uptime: 0,
    version: '0.0.0'
  },
  isConnected: false,
  settings: {
    baseUrl: savedBaseUrl,
    userId: savedUserId
  },

  addMessage: (message) =>
    set((state) => ({ messages: [...state.messages, message] })),

  updateLastMessage: (chunk, done = false) =>
    set((state) => {
      const messages = [...state.messages]
      const last = messages[messages.length - 1]
      if (!last) return state
      messages[messages.length - 1] = {
        ...last,
        content: last.content + chunk,
        isStreaming: !done
      }
      return { messages }
    }),

  setPanel: (panel) => set({ currentPanel: panel }),

  setStatus: (agentStatus) => set({ agentStatus }),

  setConnected: (isConnected) => set({ isConnected }),

  clearMessages: () => set({ messages: [] }),

  updateSettings: (partial) =>
    set((state) => {
      const updated = { ...state.settings, ...partial }
      localStorage.setItem('fab_agent_base_url', updated.baseUrl)
      localStorage.setItem('fab_agent_user_id', updated.userId)
      return { settings: updated }
    })
}))
