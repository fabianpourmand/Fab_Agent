import axios from 'axios'
import type { MemoryEntry, AgentStatus } from './types'

function getBaseUrl(): string {
  return localStorage.getItem('fab_agent_base_url') ?? (import.meta.env.VITE_API_URL ?? 'http://localhost:3000')
}

function createClient() {
  return axios.create({ baseURL: getBaseUrl() })
}

export async function sendMessage(content: string, userId: string): Promise<{ reply: string }> {
  const client = createClient()
  const response = await client.post<{ reply: string }>('/api/chat', { message: content, userId })
  return response.data
}

export async function getHealth(): Promise<AgentStatus> {
  const client = createClient()
  const response = await client.get<AgentStatus>('/api/health')
  return response.data
}

export async function searchMemory(query: string): Promise<MemoryEntry[]> {
  const client = createClient()
  const response = await client.get<MemoryEntry[]>('/api/memory/search', {
    params: { q: query }
  })
  return response.data
}

export function streamChat(
  content: string,
  userId: string,
  onChunk: (chunk: string) => void,
  onDone: () => void,
  onError: (err: Error) => void
): () => void {
  const baseUrl = getBaseUrl()
  const url = `${baseUrl}/api/chat/stream`

  const controller = new AbortController()

  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: content, userId }),
    signal: controller.signal
  })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`HTTP error: ${response.status}`)
      }
      if (!response.body) {
        throw new Error('No response body')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6).trim()
            if (data === '[DONE]') {
              onDone()
              return
            }
            try {
              const parsed = JSON.parse(data) as { content?: string }
              if (parsed.content) {
                onChunk(parsed.content)
              }
            } catch {
              // If not JSON, treat raw data as chunk
              if (data) onChunk(data)
            }
          }
        }
      }
      onDone()
    })
    .catch((err: unknown) => {
      if (err instanceof Error && err.name !== 'AbortError') {
        onError(err)
      }
    })

  return () => controller.abort()
}
