import { useEffect, useRef } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useStore } from './store'
import { getHealth } from './api'
import { Sidebar } from './components/Sidebar'
import { ChatPanel } from './components/ChatPanel'
import { MemoryPanel } from './components/MemoryPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { TeamPanel } from './components/TeamPanel'

const queryClient = new QueryClient()

function AppContent() {
  const { currentPanel, setConnected, setStatus, agentStatus, settings } = useStore()
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const healthIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  function connectWebSocket() {
    const wsUrl = settings.baseUrl.replace(/^http/, 'ws') + '/ws'

    try {
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        setConnected(true)
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current)
          reconnectTimerRef.current = null
        }
      }

      ws.onclose = () => {
        setConnected(false)
        wsRef.current = null
        // Reconnect after 3 seconds
        reconnectTimerRef.current = setTimeout(() => {
          connectWebSocket()
        }, 3000)
      }

      ws.onerror = () => {
        ws.close()
      }
    } catch {
      setConnected(false)
      reconnectTimerRef.current = setTimeout(() => {
        connectWebSocket()
      }, 3000)
    }
  }

  function pollHealth() {
    getHealth()
      .then((data) => {
        setStatus(data)
      })
      .catch(() => {
        // Health check failed silently; connection state is managed by WebSocket
      })
  }

  useEffect(() => {
    connectWebSocket()
    pollHealth()

    healthIntervalRef.current = setInterval(pollHealth, 30_000)

    return () => {
      if (wsRef.current) {
        wsRef.current.onclose = null
        wsRef.current.close()
      }
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
      }
      if (healthIntervalRef.current) {
        clearInterval(healthIntervalRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep agentStatus in closure fresh for status updates
  void agentStatus

  return (
    <div className="flex h-screen bg-gray-950 min-w-[800px] overflow-hidden">
      <Sidebar />
      <main className="flex-1 overflow-hidden bg-gray-900">
        {currentPanel === 'chat' && <ChatPanel />}
        {currentPanel === 'team' && <TeamPanel />}
        {currentPanel === 'memory' && <MemoryPanel />}
        {currentPanel === 'settings' && <SettingsPanel />}
      </main>
    </div>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppContent />
    </QueryClientProvider>
  )
}
