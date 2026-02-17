# Fab_agent

A production-ready TypeScript/Node.js AI agent framework with multi-channel support, hybrid memory, security-first design, and multi-agent orchestration.

## Overview

Fab_agent is a modular, extensible framework for building AI-powered agents that can communicate across multiple channels (Web, Telegram, Slack, Email, Voice), use various LLM providers (Claude, OpenAI, Gemini, Ollama), and execute tools with built-in security controls.

```
┌─────────────────────────────────────────────────────────────────────┐
│                         FAB_AGENT CORE                              │
├─────────────────────────────────────────────────────────────────────┤
│  Gateway Layer          │ Web Dashboard, Telegram, Slack, Email     │
│  Security Layer         │ Pairing, Injection Defense, Vault, Gates  │
│  Agent Core             │ Orchestrator, Identity, Multi-Agent Pool  │
│  Provider Layer         │ Claude, GPT, Gemini, Local LLM, Failover  │
│  Tool Layer             │ Registry, MCP, Skills, Built-in Tools     │
│  Memory Layer           │ Hybrid Search, Solutions, Documents       │
│  Scheduler Layer        │ Cron, Heartbeat, Webhooks                 │
│  Workspace Layer        │ Per-project isolation (SOUL.md pattern)   │
└─────────────────────────────────────────────────────────────────────┘
```

## Features

### Channels (5 integrated)
- **Web** - REST API, Server-Sent Events (SSE), WebSocket via Fastify
- **Telegram** - Bot with pairing codes, commands, rate limiting
- **Slack** - Socket Mode + HTTP, app_mention, slash commands
- **Email** - IMAP polling + SMTP replies, thread tracking
- **Voice** - Wake word (Porcupine) → STT (Whisper) → TTS (ElevenLabs)

### LLM Providers (4 with failover)
- **Claude** (Anthropic) - Streaming, function calling, vision, extended thinking
- **OpenAI** - GPT-4o, streaming, embeddings
- **Gemini** (Google) - Streaming, function calling
- **Ollama** - Local models, no API keys needed

### Security (Defense in depth)
- **Injection Scanner** - 40+ patterns detecting prompt injection attacks
- **Leak Scanner** - 49 patterns for API keys, passwords, tokens + entropy analysis
- **Pairing System** - 6-digit codes with expiration and rate limiting
- **Vault** - XChaCha20-Poly1305 encryption for secrets
- **Blocklist** - 36 dangerous command patterns blocked
- **Approval Gates** - Read-only, supervised, or full autonomy modes

### Memory System
- **SQLite + FTS5** - Persistent storage with full-text search
- **Hybrid Search** - RRF fusion combining semantic + keyword search
- **Embeddings** - OpenAI or Ollama for vector similarity
- **Document Processing** - PDF, DOCX, XLSX chunking into knowledge base
- **Auto-compaction** - Summarizes old context at 80% capacity

### Tools & Skills
- **Built-in Tools** - Shell, File, HTTP, Browser (Playwright)
- **Skill System** - YAML manifests for modular capabilities
- **MCP Client** - Model Context Protocol integration
- **Tool Registry** - Dynamic registration and discovery

### Agents
- **Orchestrator** - Agentic loop with tool calling and conversation history
- **Agent Pool** - Multi-agent coordination, persistent and ephemeral agents
- **Background Tasks** - Async task queue with progress tracking

### Scheduler
- **Cron Jobs** - 5-field cron expressions with macros (@hourly, @daily)
- **Heartbeats** - Named interval-based health checks
- **Webhooks** - Named handlers with optional secret validation

## Quick Start

### Prerequisites
- Node.js >= 20.0.0
- npm (comes with Node.js)

### Installation

```bash
# Clone the repository
git clone https://github.com/fabianpourmand/Fab_Agent.git
cd Fab_Agent

# Install dependencies
npm install
cd web && npm install && cd ..

# Configure environment
cp .env.example .env
# Edit .env and add your API keys
```

### Minimum Configuration

Add at least one LLM provider to `.env`:

```env
# Choose one (or more) LLM provider:
ANTHROPIC_API_KEY=sk-ant-...     # Claude (recommended)
OPENAI_API_KEY=sk-...            # OpenAI
GOOGLE_AI_API_KEY=...            # Gemini
OLLAMA_HOST=http://localhost:11434  # Local (no key needed)

# Required for security features
VAULT_MASTER_PASSWORD=your-secure-password

# Server
PORT=3000
NODE_ENV=development
```

### Running

```bash
# Terminal 1: Start backend
npm run dev

# Terminal 2: Start web dashboard
cd web && npm run dev
```

### Access Points
| Endpoint | URL |
|----------|-----|
| Web Dashboard | http://localhost:5173 |
| REST API | POST http://localhost:3000/api/chat |
| SSE Streaming | GET http://localhost:3000/api/chat/stream |
| WebSocket | ws://localhost:3000/ws |
| Health Check | GET http://localhost:3000/api/health |

## Project Structure

```
fab_agent/
├── src/
│   ├── index.ts                 # Entry point with all exports
│   ├── core/
│   │   ├── container.ts         # tsyringe DI container
│   │   ├── message-bus.ts       # Event-driven pub/sub
│   │   ├── interfaces/          # Trait-based contracts (IProvider, IChannel, etc.)
│   │   ├── types/               # Shared types and Zod schemas
│   │   └── errors/              # Error classes and utilities
│   ├── security/
│   │   ├── security.service.ts  # Main security orchestrator
│   │   ├── injection/           # Prompt injection detection
│   │   ├── leaks/               # Secret leak scanning
│   │   ├── pairing/             # 6-digit auth codes
│   │   ├── vault/               # Encrypted secret storage
│   │   ├── blocklist/           # Dangerous command filtering
│   │   └── approval/            # Execution approval gates
│   ├── memory/
│   │   ├── stores/              # SQLite + In-memory backends
│   │   ├── search/              # Hybrid RRF search + embeddings
│   │   ├── documents/           # PDF/DOCX/XLSX processing
│   │   ├── solutions/           # Auto-save successful completions
│   │   └── session/             # Context compaction
│   ├── providers/
│   │   ├── claude.provider.ts   # Anthropic Claude
│   │   ├── openai.provider.ts   # OpenAI GPT
│   │   ├── gemini.provider.ts   # Google Gemini
│   │   ├── ollama.provider.ts   # Local Ollama
│   │   └── failover.manager.ts  # Multi-provider with circuit breaker
│   ├── channels/
│   │   ├── web/                 # Fastify REST/SSE/WebSocket
│   │   ├── telegram/            # Telegraf bot
│   │   ├── slack/               # @slack/bolt
│   │   ├── email/               # IMAP + nodemailer
│   │   └── voice/               # Porcupine + Whisper + ElevenLabs
│   ├── tools/
│   │   ├── base/                # BaseTool abstract class + registry
│   │   ├── builtin/             # Shell, File, HTTP, Browser tools
│   │   ├── skills/              # YAML manifest loader
│   │   └── mcp/                 # Model Context Protocol client
│   ├── agents/
│   │   ├── orchestrator.ts      # Agentic loop with tool calling
│   │   └── agent-pool.ts        # Multi-agent coordination
│   ├── scheduler/
│   │   ├── cron.engine.ts       # Cron parser and scheduler
│   │   ├── heartbeat.service.ts # Named interval heartbeats
│   │   ├── webhook.handler.ts   # Webhook registry
│   │   └── scheduler.service.ts # Job management (IScheduler)
│   ├── identity/
│   │   ├── soul.parser.ts       # SOUL.md / IDENTITY.md parsing
│   │   ├── profiles.ts          # Built-in agent profiles
│   │   └── identity.service.ts  # Profile + soul merging
│   └── observability/
│       └── logger.ts            # Pino logging with redaction
├── web/                         # React + Vite dashboard
│   ├── src/
│   │   ├── App.tsx              # Main layout with WebSocket
│   │   ├── components/          # ChatPanel, MemoryPanel, Settings, Sidebar
│   │   ├── store.ts             # Zustand state management
│   │   └── api.ts               # Axios + SSE client
│   └── vite.config.ts
├── skills/                      # Example skills
│   ├── github/                  # GitHub API integration
│   ├── summarizer/              # Text summarization
│   └── image-gen/               # DALL-E image generation
├── docs/                        # Documentation
│   ├── README.md                # Overview
│   └── channels/                # Per-channel guides
├── Dockerfile                   # Multi-stage production build
├── docker-compose.yml           # Container orchestration
└── .env.example                 # Environment template
```

## Architecture

### Data Flow

```
1. User Input → Channel (Telegram/Web/Slack/Email/Voice)
2. Channel creates InboundMessage → dispatches to handlers
3. Message Bus emits events → Security middleware intercepts
4. Security scans for injection/leaks → validates pairing
5. Agent Orchestrator receives message → builds conversation context
6. Provider (Claude/OpenAI/etc.) generates completion
7. If tool calls returned → execute tools → loop back to provider
8. Final response → Channel sends OutboundMessage to user
9. Memory stores conversation for future context
```

### Core Patterns

| Pattern | Implementation | Purpose |
|---------|----------------|---------|
| Dependency Injection | tsyringe with tokens | Loose coupling, testability |
| Event Bus | MessageBus + Zod validation | Decoupled async communication |
| Middleware Chain | Priority-ordered handlers | Cross-cutting concerns |
| Repository | IMemory, IProvider abstractions | Backend-agnostic storage |
| Strategy | ITool interface + registry | Pluggable capabilities |
| Facade | SecurityService | Unified security API |
| Circuit Breaker | FailoverManager | Provider resilience |

## Available Commands

```bash
# Development
npm run dev              # Start with hot-reload
npm run build            # Build TypeScript to dist/
npm start                # Run production build

# Quality
npm run typecheck        # TypeScript type checking
npm test                 # Run vitest tests (383 tests)
npm run test:coverage    # Tests with coverage report
npm run lint             # ESLint linting

# Documentation
npm run docs             # Generate TypeDoc API docs

# Docker
docker-compose up -d     # Build and run containerized
docker-compose logs -f   # View logs
```

## Configuration Reference

See `.env.example` for all options. Key variables:

| Variable | Required | Description |
|----------|----------|-------------|
| `ANTHROPIC_API_KEY` | One LLM required | Claude API key |
| `OPENAI_API_KEY` | One LLM required | OpenAI API key |
| `VAULT_MASTER_PASSWORD` | Yes | Encryption master key |
| `TELEGRAM_BOT_TOKEN` | For Telegram | Bot token from @BotFather |
| `SLACK_BOT_TOKEN` | For Slack | Slack app bot token |
| `PORT` | No (default: 3000) | HTTP server port |

## Testing

The framework includes 383 tests with >80% coverage on core modules:

```bash
npm test                 # Run all tests
npm run test:coverage    # With coverage report
```

| Module | Coverage | Tests |
|--------|----------|-------|
| Security/Pairing | 99.32% | 32 |
| Security/Vault | 97.67% | 34 |
| Security/Blocklist | 98.91% | 24 |
| Scheduler | 91.90% | 84 |
| Memory/Stores | 87.87% | 52 |
| Core/MessageBus | 82.22% | 70 |

## Extending the Framework

### Adding a New Tool

```typescript
import { BaseTool, ToolResult, ExecutionContext } from 'fab_agent'
import { z } from 'zod'

const WeatherInputSchema = z.object({
  city: z.string().describe('City name'),
})

export class WeatherTool extends BaseTool {
  name = 'weather'
  description = 'Get current weather for a city'
  inputSchema = WeatherInputSchema

  protected async executeInternal(
    params: z.infer<typeof WeatherInputSchema>,
    context: ExecutionContext
  ): Promise<ToolResult> {
    const weather = await fetchWeather(params.city)
    return { status: 'success', output: weather }
  }
}
```

### Adding a New Provider

Implement `IProvider` from `src/core/interfaces`:

```typescript
import { IProvider, CompletionRequest, CompletionResponse } from 'fab_agent'

export class MyProvider implements IProvider {
  name = 'my-provider'
  priority = 10
  capabilities = [ProviderCapability.COMPLETION, ProviderCapability.STREAMING]

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    // Implementation
  }

  async *stream(request: CompletionRequest): AsyncIterable<StreamChunk> {
    // Implementation
  }

  async healthCheck(): Promise<HealthCheckResult> {
    // Implementation
  }
}
```

### Adding a New Channel

Implement `IChannel` from `src/core/interfaces`:

```typescript
import { IChannel, InboundMessage, OutboundMessage } from 'fab_agent'

export class MyChannel implements IChannel {
  name = 'my-channel'
  type = ChannelType.CUSTOM

  async initialize(config: ChannelConfig): Promise<void> { }
  async start(): Promise<void> { }
  async stop(): Promise<void> { }
  async send(message: OutboundMessage): Promise<void> { }
  onMessage(handler: MessageHandler): void { }
}
```

## Inspirations

This framework draws inspiration from:
- [OpenClaw](https://github.com/claw-ai/openclaw) - Trait-based architecture
- [Agent Zero](https://github.com/frdel/agent-zero) - Solution memory pattern
- ZeroClaw, NanoClaw, PicoClaw, IronClaw, TinyClaw, SafeClaw

## License

MIT

## Contributing

Contributions welcome! Please read the existing code patterns and ensure tests pass before submitting PRs.

```bash
# Before submitting
npm run typecheck
npm test
npm run lint
```
