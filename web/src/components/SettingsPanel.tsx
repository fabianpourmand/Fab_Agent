import { useState, useEffect } from 'react'
import { useStore } from '../store'
import { getHealth } from '../api'
import type { AgentStatus } from '../types'

export function SettingsPanel() {
  const { settings, updateSettings, isConnected } = useStore()
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl)
  const [userId, setUserId] = useState(settings.userId)
  const [healthData, setHealthData] = useState<AgentStatus | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    getHealth()
      .then((data) => {
        setHealthData(data)
        setHealthError(null)
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Health check failed'
        setHealthError(message)
      })
  }, [])

  function handleSave() {
    const finalUserId = userId.trim() || crypto.randomUUID()
    updateSettings({ baseUrl: baseUrl.trim() || 'http://localhost:3000', userId: finalUserId })
    setUserId(finalUserId)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  function handleRegenerateUserId() {
    const newId = crypto.randomUUID()
    setUserId(newId)
  }

  function formatUptime(seconds: number): string {
    if (seconds < 60) return `${seconds}s`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    return `${h}h ${m}m`
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="px-6 py-4 border-b border-gray-800 shrink-0">
        <h2 className="text-lg font-semibold text-gray-100 mb-1">Settings</h2>
        <p className="text-xs text-gray-500">Configure connection and preferences</p>
      </div>

      <div className="px-6 py-6 space-y-6 max-w-lg">
        {/* Connection Status */}
        <div className="bg-gray-800 rounded-xl p-4">
          <h3 className="text-sm font-medium text-gray-300 mb-3">Connection</h3>
          <div className="flex items-center gap-3">
            <div className={`w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
            <span className="text-sm text-gray-300">
              WebSocket: {isConnected ? 'Connected' : 'Disconnected'}
            </span>
          </div>
        </div>

        {/* API Base URL */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            API Base URL
          </label>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="http://localhost:3000"
            className="w-full bg-gray-800 text-gray-100 placeholder-gray-500 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-blue-500 transition-all"
          />
          <p className="text-xs text-gray-600 mt-1">Base URL for the Fastify backend API</p>
        </div>

        {/* User ID */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            User ID
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="Auto-generated UUID"
              className="flex-1 bg-gray-800 text-gray-100 placeholder-gray-500 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-blue-500 transition-all font-mono"
            />
            <button
              onClick={handleRegenerateUserId}
              className="px-3 py-2.5 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-xl text-xs transition-colors"
              title="Generate new UUID"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          </div>
          <p className="text-xs text-gray-600 mt-1">Identifies you in conversations. Stored in localStorage.</p>
        </div>

        {/* Save Button */}
        <button
          onClick={handleSave}
          className="w-full bg-blue-600 hover:bg-blue-500 text-white rounded-xl px-4 py-2.5 text-sm font-medium transition-colors"
        >
          {saved ? 'Saved!' : 'Save Settings'}
        </button>

        {/* Version Info */}
        <div className="bg-gray-800 rounded-xl p-4">
          <h3 className="text-sm font-medium text-gray-300 mb-3">Backend Info</h3>
          {healthError ? (
            <p className="text-sm text-red-400">{healthError}</p>
          ) : healthData ? (
            <dl className="space-y-2">
              <div className="flex justify-between">
                <dt className="text-xs text-gray-500">Version</dt>
                <dd className="text-xs text-gray-300 font-mono">{healthData.version}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-xs text-gray-500">Status</dt>
                <dd className="text-xs text-gray-300 capitalize">{healthData.status}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-xs text-gray-500">Uptime</dt>
                <dd className="text-xs text-gray-300">{formatUptime(healthData.uptime)}</dd>
              </div>
            </dl>
          ) : (
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-gray-500">Loading...</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
