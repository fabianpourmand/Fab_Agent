# Web Channel

The Web Channel provides HTTP-based communication with the agent through REST APIs, Server-Sent Events (SSE) for streaming, and WebSocket for real-time bidirectional messaging.

## Overview

- **REST API**: Request/response pattern via `POST /api/chat`
- **SSE Streaming**: Real-time updates via `GET /api/chat/stream`
- **WebSocket**: Bidirectional messaging via `/ws`
- **Built on**: Fastify with CORS and WebSocket plugins

## Configuration

```typescript
import { WebChannel, registerChannel } from 'fab_agent'

const webChannel = new WebChannel()

await webChannel.initialize({
  type: 'web',
  enabled: true,
  options: {
    port: 3000,                    // HTTP server port (default: 3000)
    host: '0.0.0.0',               // Server host (default: '0.0.0.0')
    corsOrigins: true,             // CORS origins (string | string[] | boolean)
    authToken: 'your-secret',      // Bearer token for auth (optional)
    requireAuth: true,             // Require authentication (default: false)
    maxMessageSize: 10240,         // Max message size in bytes (default: 10KB)
    sseKeepaliveMs: 30000,         // SSE keepalive interval (default: 30s)
    wsPingIntervalMs: 25000,       // WebSocket ping interval (default: 25s)
    agentVersion: '1.0.0',         // Version shown in health endpoint
  },
  rateLimit: {
    maxRequests: 100,              // Max requests per window
    windowMs: 60000,               // Rate limit window (1 minute)
  },
})

await webChannel.start()
```

### Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `port` | `number` | `3000` | HTTP server port |
| `host` | `string` | `'0.0.0.0'` | Server bind address |
| `corsOrigins` | `string \| string[] \| boolean` | `true` | CORS allowed origins |
| `authToken` | `string` | - | Bearer token for authentication |
| `requireAuth` | `boolean` | `false` | Require auth for protected endpoints |
| `maxMessageSize` | `number` | `10240` | Maximum message size in bytes |
| `sseKeepaliveMs` | `number` | `30000` | SSE keepalive ping interval |
| `wsPingIntervalMs` | `number` | `25000` | WebSocket ping interval |
| `agentVersion` | `string` | `'1.0.0'` | Version for health endpoint |

## REST API Endpoints

### POST /api/chat

Send a message to the agent.

**Request:**

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-secret" \
  -d '{
    "userId": "user-123",
    "content": "Hello, agent!",
    "channelId": "optional-channel-id",
    "userName": "John",
    "metadata": { "source": "web" }
  }'
```

**Response:**

```json
{
  "success": true,
  "messageId": "550e8400-e29b-41d4-a716-446655440000",
  "sessionId": "session-uuid",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

### GET /api/health

Health check endpoint (no authentication required).

```bash
curl http://localhost:3000/api/health
```

**Response:**

```json
{
  "status": "ok",
  "uptime": 3600,
  "version": "1.0.0",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

### GET /api/status

Channel status and connected clients.

```bash
curl http://localhost:3000/api/status
```

**Response:**

```json
{
  "channel": {
    "name": "web",
    "type": "web",
    "active": true,
    "connectedClients": 5
  },
  "server": {
    "uptime": 3600,
    "port": 3000,
    "host": "0.0.0.0"
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

### GET /api/memory/search

Search agent memory.

```bash
curl "http://localhost:3000/api/memory/search?q=hello&limit=10" \
  -H "Authorization: Bearer your-secret"
```

## SSE Streaming

Connect to receive real-time updates from the agent.

### Connection

```javascript
const eventSource = new EventSource(
  'http://localhost:3000/api/chat/stream?userId=user-123&channelId=channel-456'
)

eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data)
  console.log('Event:', data.type, data.payload)
}

eventSource.onerror = (error) => {
  console.error('SSE error:', error)
}
```

### Event Types

| Event Type | Description |
|------------|-------------|
| `connected` | Connection established |
| `message` | Agent response message |
| `typing` | Agent is typing |
| `error` | Error occurred |
| `ping` | Keepalive ping |
| `disconnected` | Connection closed |

### Event Format

```json
{
  "type": "message",
  "sessionId": "session-uuid",
  "payload": {
    "content": "Hello! How can I help you?",
    "messageId": "msg-uuid"
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

## WebSocket

Bidirectional real-time communication.

### Connection

```javascript
const ws = new WebSocket('ws://localhost:3000/ws?userId=user-123&channelId=channel-456')

ws.onopen = () => {
  console.log('WebSocket connected')
}

ws.onmessage = (event) => {
  const message = JSON.parse(event.data)
  console.log('Received:', message.type, message.payload)
}

// Send a message
ws.send(JSON.stringify({
  type: 'message',
  payload: {
    content: 'Hello from WebSocket!',
    userId: 'user-123',
    channelId: 'channel-456'
  }
}))

// Send ping
ws.send(JSON.stringify({ type: 'ping' }))

// Request status
ws.send(JSON.stringify({ type: 'status' }))
```

### Message Types

**Outbound (client to server):**

| Type | Description |
|------|-------------|
| `message` | Send a message to the agent |
| `ping` | Keepalive ping |
| `status` | Request channel status |

**Inbound (server to client):**

| Type | Description |
|------|-------------|
| `connected` | Connection confirmed |
| `message` | Agent response |
| `pong` | Response to ping |
| `status` | Channel status |
| `error` | Error message |

### Message Format

```typescript
interface WebSocketMessage {
  type: 'message' | 'ping' | 'pong' | 'status' | 'error' | 'connected'
  payload?: {
    content?: string
    userId?: string
    channelId?: string
    messageId?: string
    status?: string
    error?: string
    uptime?: number
    version?: string
  }
  timestamp?: string
}
```

## React Integration

Example React hook for WebSocket communication:

```typescript
import { useState, useEffect, useCallback, useRef } from 'react'

interface Message {
  id: string
  content: string
  sender: 'user' | 'agent'
  timestamp: Date
}

export function useAgentChat(userId: string) {
  const [messages, setMessages] = useState<Message[]>([])
  const [isConnected, setIsConnected] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    const ws = new WebSocket(`ws://localhost:3000/ws?userId=${userId}`)
    wsRef.current = ws

    ws.onopen = () => setIsConnected(true)
    ws.onclose = () => setIsConnected(false)

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data)
      if (data.type === 'message' && data.payload?.content) {
        setMessages((prev) => [
          ...prev,
          {
            id: data.payload.messageId ?? crypto.randomUUID(),
            content: data.payload.content,
            sender: 'agent',
            timestamp: new Date(),
          },
        ])
      }
    }

    return () => ws.close()
  }, [userId])

  const sendMessage = useCallback((content: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      const message: Message = {
        id: crypto.randomUUID(),
        content,
        sender: 'user',
        timestamp: new Date(),
      }

      setMessages((prev) => [...prev, message])

      wsRef.current.send(JSON.stringify({
        type: 'message',
        payload: { content, userId },
      }))
    }
  }, [userId])

  return { messages, sendMessage, isConnected }
}
```

## Message Handler

Register handlers to process incoming messages:

```typescript
webChannel.onMessage(async (message) => {
  console.log('Received message:', {
    id: message.id,
    userId: message.userId,
    content: message.content,
    channelId: message.channelId,
  })

  // Process and respond
  const response = await processWithAgent(message.content)

  await webChannel.send({
    channelId: message.channelId,
    userId: message.userId,
    content: response,
  })
})
```

## Error Handling

All endpoints return standardized error responses:

```json
{
  "success": false,
  "error": "Error description",
  "code": "ERROR_CODE",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `UNAUTHORIZED` | 401 | Missing or invalid Bearer token |
| `INVALID_TOKEN` | 401 | Token does not match |
| `VALIDATION_ERROR` | 400 | Request body validation failed |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |
| `PROCESSING_ERROR` | 500 | Internal processing error |

## Utility Methods

```typescript
// Get number of connected clients
const clientCount = webChannel.getConnectedClientCount()

// Get all connected session IDs
const sessionIds = webChannel.getConnectedSessionIds()

// Check if channel is active
const isActive = webChannel.isActive
```
