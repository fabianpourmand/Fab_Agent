# Fab_agent

A TypeScript/Node.js AI agent framework with multi-channel support, hybrid memory, security-first design, and multi-agent orchestration.

## Features

- **Multi-Channel Support**: Web, Telegram, Slack, Email, and Voice interfaces
- **Security-First**: Encryption, injection scanning, leak detection, and approval workflows
- **Hybrid Memory**: SQLite-based persistent memory with semantic search
- **Multi-Agent Orchestration**: Agent pools, task delegation, and background processing
- **Scheduler**: Cron-based job scheduling, heartbeats, and webhook handlers
- **Tool System**: Extensible tool registry with approval levels

## Installation

```bash
# Clone the repository
git clone https://github.com/your-org/fab_agent.git
cd fab_agent

# Install dependencies
npm install

# Build the project
npm run build
```

## Quick Start

```typescript
import {
  setupContainer,
  initializeAll,
  WebChannel,
  registerChannel,
  getChannel,
} from 'fab_agent'

// Initialize the DI container
await setupContainer()

// Register and configure the web channel
const webChannel = new WebChannel()
registerChannel('web', webChannel)

await webChannel.initialize({
  type: 'web',
  enabled: true,
  options: {
    port: 3000,
    corsOrigins: true,
  },
})

// Register a message handler
webChannel.onMessage(async (message) => {
  console.log('Received:', message.content)

  await webChannel.send({
    channelId: message.channelId,
    userId: message.userId,
    content: 'Hello from Fab_agent!',
  })
})

// Start the channel
await webChannel.start()

console.log('Agent running on http://localhost:3000')
```

## Architecture

```
+------------------------------------------------------------------+
|                         Fab_agent Framework                       |
+------------------------------------------------------------------+
|                                                                   |
|  +-----------+  +-----------+  +-----------+  +-----------+      |
|  |    Web    |  | Telegram  |  |   Slack   |  |   Email   |      |
|  |  Channel  |  |  Channel  |  |  Channel  |  |  Channel  |      |
|  +-----------+  +-----------+  +-----------+  +-----------+      |
|        |              |              |              |             |
|        +------+-------+------+-------+------+-------+             |
|               |              |              |                     |
|               v              v              v                     |
|  +--------------------------------------------------------+      |
|  |                     Message Bus                         |      |
|  |              (Event-driven architecture)                |      |
|  +--------------------------------------------------------+      |
|               |              |              |                     |
|        +------+-------+------+-------+------+-------+             |
|        |              |              |              |             |
|        v              v              v              v             |
|  +-----------+  +-----------+  +-----------+  +-----------+      |
|  |   Agent   |  |  Memory   |  | Security  |  |   Tools   |      |
|  |Orchestr.  |  |  System   |  |  Module   |  |  Registry |      |
|  +-----------+  +-----------+  +-----------+  +-----------+      |
|        |              |              |              |             |
|        v              v              v              v             |
|  +--------------------------------------------------------+      |
|  |                  LLM Providers                          |      |
|  |        (Claude, OpenAI, Ollama, Gemini)                |      |
|  +--------------------------------------------------------+      |
|                                                                   |
+------------------------------------------------------------------+
```

## Channels

Fab_agent supports multiple communication channels:

| Channel | Description | Documentation |
|---------|-------------|---------------|
| Web | HTTP REST, SSE streaming, WebSocket | [Web Channel](./channels/web.md) |
| Telegram | Telegram Bot with pairing flow | [Telegram Channel](./channels/telegram.md) |
| Slack | Slack App with Socket Mode | [Slack Channel](./channels/slack.md) |
| Email | IMAP/SMTP email integration | [Email Channel](./channels/email.md) |
| Voice | Wake word, STT, TTS pipeline | [Voice Channel](./channels/voice.md) |

## Core Concepts

### Dependency Injection

Fab_agent uses `tsyringe` for dependency injection. All components are registered with the container:

```typescript
import { setupContainer, registerChannel, getChannel } from 'fab_agent'

await setupContainer()
registerChannel('web', new WebChannel())
const channel = getChannel('web')
```

### Message Flow

1. **Inbound**: Channel receives message -> Message Bus dispatches to handlers
2. **Processing**: Agent processes message with tools and memory
3. **Outbound**: Response sent back through the originating channel

### Security

All channels implement security features:

- Rate limiting per user/session
- Input validation with Zod schemas
- Injection scanning for prompt attacks
- Leak detection for sensitive data
- Approval workflows for sensitive actions

## API Documentation

Generated API documentation is available at [docs/api](./api/index.html).

To regenerate:

```bash
npm run docs
```

## Development

```bash
# Run in development mode
npm run dev

# Type checking
npm run typecheck

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Lint
npm run lint
```

## Requirements

- Node.js >= 20.0.0
- TypeScript 5.x

## License

MIT
