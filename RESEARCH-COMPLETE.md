# Fab_agent - Complete Research & Implementation Guide

> **Purpose**: This document contains all research, architectural decisions, and implementation details for the Fab_agent AI framework. Use this as the source of truth if context is compacted or a new agent takes over.

> **Last Updated**: 2024-02-16
> **Status**: Research Complete, Ready for Implementation

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Reference Repositories Analyzed](#reference-repositories-analyzed)
3. [Architecture Design](#architecture-design)
4. [Security Layer](#security-layer)
5. [Memory System](#memory-system)
6. [Dashboard & Web UI](#dashboard--web-ui)
7. [Local LLM Integration](#local-llm-integration)
8. [Multi-Agent Patterns](#multi-agent-patterns)
9. [Voice Integration](#voice-integration)
10. [Implementation Phases](#implementation-phases)
11. [Dependencies](#dependencies)
12. [What's Done vs What's Left](#whats-done-vs-whats-left)

---

## Project Overview

**Goal**: Build a custom TypeScript/Node.js AI agent framework combining the best features from 10 reference implementations.

**Tech Stack**:
- **Language**: TypeScript/Node.js
- **Primary Channels**: Web Dashboard + Telegram
- **Target Features**: All 41 features from ingredients list
- **Architecture**: Trait-based modularity (ZeroClaw pattern)

**Key Design Principles**:
1. Security-first (IronClaw patterns)
2. Trait-based interfaces for swappability (ZeroClaw)
3. Skills over features (NanoClaw)
4. Computer as tool (Agent Zero)
5. Workspace isolation (PicoClaw SOUL.md pattern)

---

## Reference Repositories Analyzed

### 1. OpenClaw (TypeScript)
- **URL**: https://github.com/openclaw/openclaw
- **Features**: Full-featured personal AI assistant, multi-channel (WhatsApp, Telegram, Slack, Discord, etc.), WebSocket gateway, skills system, browser control, voice wake, DM pairing security
- **Key Patterns**: Plugin architecture, Canvas/A2UI visual workspace

### 2. ZeroClaw (Rust)
- **URL**: https://github.com/openagen/zeroclaw
- **Features**: Ultra-lightweight (<5MB), trait-based 8 subsystems (Provider, Channel, Memory, Tool, Runtime, Observer, Tunnel, IdentityConfig), hybrid vector+FTS5 search, 22+ LLM backends
- **Key Patterns**: Trait-based modularity, SQLite with no external dependencies

### 3. NanoClaw (TypeScript, 5.2K lines)
- **URL**: https://github.com/gavrielc/nanoclaw
- **Features**: Claude Agent SDK, container isolation, group-specific memory, WhatsApp via Baileys
- **Key Patterns**: "Skills over features" model, .claude/skills/ directory

### 4. Agent Zero (Python)
- **URL**: https://github.com/frdel/agent-zero
- **Features**: Multi-agent cooperation with subordinates, "computer as tool" pattern, full customization via prompts, Web UI with React, solution memory
- **Key Patterns**: Hierarchical agents, background workers, memory dashboard

### 5. TinyClaw (TypeScript)
- **URL**: https://github.com/jlia0/tinyclaw
- **Features**: Multi-agent with parallel processing, file-based message queue, team collaboration with hand-offs, TUI dashboard
- **Key Patterns**: Agent teams, Discord/Telegram/WhatsApp support

### 6. NanoBot (Python)
- **URL**: https://github.com/HKUDS/nanobot
- **Features**: Ultra-lightweight (~3.6K lines), 9+ channel support, MCP protocol, voice transcription
- **Key Patterns**: Message bus architecture, modular provider pattern

### 7. PicoClaw (Go)
- **URL**: https://github.com/sipeed/picoclaw
- **Features**: Ultra-lightweight (<10MB RAM), sandboxed execution, SOUL.md/IDENTITY.md/HEARTBEAT.md workspace pattern
- **Key Patterns**: Workspace templates, cross-platform single binary

### 8. IronClaw (Rust)
- **URL**: https://github.com/nearai/ironclaw
- **Features**: WASM sandbox, capability-based permissions, prompt injection defense, AES-256-GCM secrets, leak detection, hybrid search with RRF
- **Key Patterns**: Security-first, boundary injection for secrets

### 9. SafeClaw (Python)
- **URL**: https://github.com/princezuda/safeclaw
- **Features**: Zero-LLM alternative, local Whisper + Piper for voice, RSS aggregation, VADER sentiment analysis, sandboxed shell
- **Key Patterns**: Offline-first, local text analysis, no API costs

### 10. Awesome-OpenClaw
- **URL**: https://github.com/rohitg00/awesome-openclaw
- **Features**: Curated resources, hosting guides, security hardening, performance benchmarks

---

## Architecture Design

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         FAB_AGENT CORE                               │
├─────────────────────────────────────────────────────────────────────┤
│  Gateway Layer          │ Web Dashboard, Telegram, Slack, Email     │
│  Security Layer         │ Pairing, Injection Defense, Vault, Gates  │
│  Agent Core            │ Orchestrator, Identity, Multi-Agent Pool   │
│  Provider Layer        │ Claude, GPT, Gemini, Local LLM, Failover   │
│  Tool Layer            │ Registry, MCP, Skills, Built-in Tools      │
│  Memory Layer          │ Hybrid Search, Solutions, Documents        │
│  Scheduler Layer       │ Cron, Heartbeat, Webhooks                  │
│  Workspace Layer       │ Per-project isolation (SOUL.md pattern)    │
└─────────────────────────────────────────────────────────────────────┘
```

### Directory Structure

```
fab_agent/
├── src/
│   ├── index.ts                     # Entry point
│   ├── core/
│   │   ├── interfaces/              # All trait-based interfaces
│   │   ├── types/                   # Shared types
│   │   ├── errors/                  # Custom errors
│   │   ├── container.ts             # DI container (tsyringe)
│   │   └── message-bus.ts           # Event-driven communication
│   ├── providers/                   # LLM providers
│   │   ├── claude.provider.ts
│   │   ├── openai.provider.ts
│   │   ├── local.provider.ts        # Ollama support
│   │   └── failover.manager.ts
│   ├── channels/                    # Communication channels
│   │   ├── telegram/
│   │   ├── web/
│   │   ├── slack/
│   │   ├── email/
│   │   └── voice/
│   ├── security/                    # Security layer
│   │   ├── pairing/
│   │   ├── injection/
│   │   ├── leaks/
│   │   ├── approval/
│   │   ├── vault/
│   │   └── blocklist/
│   ├── identity/                    # Soul.md, profiles, behavior
│   ├── memory/                      # Memory subsystem
│   │   ├── stores/                  # SQLite + FTS5 + sqlite-vec
│   │   ├── search/                  # Hybrid RRF search
│   │   ├── solutions/               # Solution memory
│   │   ├── documents/               # Knowledge base
│   │   └── session/                 # Auto-compaction
│   ├── tools/                       # Tool system
│   │   ├── builtin/                 # Shell, file, http, browser
│   │   ├── skills/                  # Skill system
│   │   └── mcp/                     # MCP protocol
│   ├── agents/                      # Multi-agent orchestration
│   ├── scheduler/                   # Cron, heartbeat, webhooks
│   ├── workspace/                   # Project isolation
│   ├── plugins/                     # Plugin SDK
│   └── observability/               # Logging, metrics
├── web/                             # Web dashboard (React)
├── workspaces/                      # Per-project workspaces
├── skills/                          # User-installed skills
├── plugins/                         # User-installed plugins
└── data/                            # SQLite, documents, sessions
```

### Core Interfaces (Trait-Based)

```typescript
// IProvider - LLM Provider Interface
interface IProvider {
  readonly name: string
  readonly priority: number
  complete(request: CompletionRequest): Promise<CompletionResponse>
  stream(request: CompletionRequest): AsyncIterable<StreamChunk>
  healthCheck(): Promise<HealthStatus>
}

// IChannel - Communication Channel Interface
interface IChannel {
  readonly name: string
  readonly type: ChannelType
  initialize(config: ChannelConfig): Promise<void>
  start(): Promise<void>
  stop(): Promise<void>
  send(userId: string, message: OutboundMessage): Promise<void>
  onMessage(handler: MessageHandler): void
}

// IMemory - Memory Backend Interface
interface IMemory {
  store(entry: MemoryEntry): Promise<string>
  search(query: SearchQuery): Promise<MemoryEntry[]>
  searchHybrid(query: string, limit?: number): Promise<SearchResult[]>
  compact(sessionId: string): Promise<CompactionResult>
}

// ITool - Tool/Skill Interface
interface ITool {
  readonly name: string
  readonly description: string
  readonly schema: ToolSchema
  execute(params: unknown, context: ExecutionContext): Promise<ToolResult>
}

// ISecurity - Security Layer Interface
interface ISecurity {
  validatePairingCode(userId: string, code: string): Promise<boolean>
  scanForInjection(content: string): Promise<InjectionScanResult>
  scanForSecretLeaks(content: string): Promise<LeakScanResult>
  requestApproval(action: PendingAction): Promise<ApprovalResult>
}
```

---

## Security Layer

### 6 Security Features

| Feature | Description | Implementation |
|---------|-------------|----------------|
| **Prompt Injection Defense** | Multi-layered pattern detection (40+ patterns), semantic analysis, encoding detection | `src/security/injection/` |
| **Secret Leak Detection** | Pattern matching for API keys, entropy analysis, known-secret hashing, auto-redaction | `src/security/leaks/` |
| **Pairing Code Access** | 6-digit cryptographically secure codes, time-limited sessions | `src/security/pairing/` |
| **Encrypted Secret Store** | XChaCha20-Poly1305 encryption (@noble/ciphers), PBKDF2 key derivation, boundary injection | `src/security/vault/` |
| **Command Blocklist** | Dangerous command patterns, path traversal protection, safe alternatives | `src/security/blocklist/` |
| **Execution Approval Gates** | Three levels (read-only, supervised, full autonomy), per-action approval workflows | `src/security/approval/` |

### Security Flow

```
User Input → Rate Limiter → Pairing Check → Injection Defense → AI Model
     ↓                                                              ↓
Response ← Output Sanitizer ← Leak Detection ← Approval Gate ← Tool Execution
```

### Crypto Libraries

- `@noble/ciphers` - XChaCha20-Poly1305 encryption
- `@noble/hashes` - SHA-256, PBKDF2, HKDF

### Sandboxing Strategy

- **Docker + gVisor** for shell execution (production)
- **isolated-vm** for JavaScript evaluation
- **Subprocess** with capabilities for lightweight isolation

---

## Memory System

### Hybrid Search Architecture

```typescript
// SQLite + FTS5 + sqlite-vec
// Reciprocal Rank Fusion (RRF) for combining results
// RRF Formula: score = sum(1 / (k + rank)) where k = 60

async searchHybrid(query: string, limit = 10, rrrK = 60): Promise<SearchResult[]> {
  const [keywordResults, semanticResults] = await Promise.all([
    this.searchKeyword(query, limit * 2),
    this.searchSemantic(query, limit * 2)
  ])
  // RRF fusion logic...
}
```

### Memory Types

1. **Conversation Memory** - Chat history with auto-compaction
2. **Solution Memory** - Auto-saved successful task completions (Agent Zero pattern)
3. **Document Knowledge Base** - PDF, DOCX, XLSX with chunking
4. **Fact/Preference Memory** - User-specific information

### Document Processing

- `pdf-parse` - PDF extraction
- `mammoth` - DOCX extraction
- `xlsx` - Spreadsheet parsing
- Semantic chunking with overlap (512 tokens, 50 overlap)

### Session Auto-Compaction

- Trigger at 80% context window capacity
- LLM-based summarization of old messages
- Preserve recent N messages and system prompts
- Store summaries in memory for future recall

---

## Dashboard & Web UI

### Layout (Agent Zero/OpenClaw Pattern)

```
┌─────────────────────────────────────────────────────────────────────────┐
│  [Chat] [Trace] [Tools] [Memory] [Files] [Tasks] [Settings]            │
├─────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────────────────┐  ┌──────────────────────────────────┐  │
│  │   💬 Chat Panel             │  │  📊 Metrics Sidebar              │  │
│  │   - SSE streaming           │  │  - Tokens (in/out/cost)          │  │
│  │   - Thinking indicators     │  │  - Latency                       │  │
│  │   - Session save/load       │  │  - Model info                    │  │
│  │                             │  │  - Connection status             │  │
│  │   🤖 Agent is thinking...   │  │  - Active tools count            │  │
│  │      └─ Analyzing request   │  └──────────────────────────────────┘  │
│  │      └─ Planning steps      │                                        │
│  └─────────────────────────────┘                                        │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │  📈 Execution Trace Timeline                                      │   │
│  │  - Span hierarchy, flame graph, duration/latency                 │   │
│  └──────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────┘
```

### Panels

| Panel | Description | Key Components |
|-------|-------------|----------------|
| **Chat** | Primary interaction | MessageList, MessageInput, StreamingMessage, ThinkingIndicator |
| **Trace** | Execution visualization | SpanTimeline, FlameGraph (AgentPrism), SpanDetails |
| **Tools** | Tool status | ToolQueue, ToolExecution, ResultViewer |
| **Memory** | Knowledge visualization | SemanticSearch, KnowledgeGraph (vis-network), SolutionCache |
| **Files** | File browser | FileTree, FilePreview, FileUpload |
| **Tasks** | Scheduler | CalendarView, TaskQueue, TaskEditor |

### Real-Time Architecture

- **SSE** for streaming agent responses (server → client)
- **WebSocket** for interactive features (bidirectional)
- TanStack Query for server state
- Zustand for client state

### Frontend Stack

```json
{
  "react": "^19.0",
  "@tanstack/react-query": "^5.0",
  "zustand": "^4.5",
  "tailwindcss": "^3.4",
  "recharts": "^2.10",
  "vis-network": "^9.1",
  "react-resizable-panels": "^2.0"
}
```

---

## Local LLM Integration

### Ollama Integration

```typescript
import { Ollama } from 'ollama'

const ollama = new Ollama({ host: 'http://localhost:11434' })

// Streaming chat
async function streamChat(messages: Message[]) {
  const response = await ollama.chat({
    model: 'mistral',
    messages,
    stream: true,
  })
  for await (const chunk of response) {
    process.stdout.write(chunk.message.content)
  }
}

// Local embeddings for vector search
async function generateEmbeddings(text: string) {
  const result = await ollama.embed({
    model: 'mistral',
    input: text,
  })
  return result.embeddings[0]
}
```

### Provider Options

| Provider | Use Case | npm Package |
|----------|----------|-------------|
| **Ollama** | Primary local LLM | `ollama` |
| **node-llama-cpp** | Native performance | `node-llama-cpp` |
| **LM Studio** | OpenAI-compatible | `openai` (custom baseURL) |
| **vLLM** | High-throughput serving | `openai` (custom baseURL) |
| **LocalAI** | Docker drop-in | `openai` (custom baseURL) |

### Hybrid Cloud/Local Routing

```typescript
class HybridLLMRouter {
  // Priority-based provider selection
  // Try local first, fall back to cloud
  // Cache results for repeated queries
  // Route by task complexity (simple → local, complex → cloud)
}
```

### Model Selection by Task

| Task | Local Model | Cloud Model |
|------|-------------|-------------|
| Code | codellama:13b | gpt-4 |
| Writing | mistral:latest | gpt-4-turbo |
| Reasoning | neural-chat | claude-3-opus |
| Chat | phi:latest | gpt-3.5-turbo |

---

## Multi-Agent Patterns

### Hierarchical Agent Spawning (Agent Zero Pattern)

```typescript
class Agent {
  async spawnSubordinate(task: Task): Promise<Agent> {
    const subordinate = new Agent({
      agentNumber: this.agentNumber + 1,
      parent: this,
      sharedContext: this.context,
      isolatedMemory: new Map()
    })
    return subordinate
  }

  async delegateTask(task: Task): Promise<TaskResult> {
    const subordinate = await this.spawnSubordinate(task)
    return subordinate.execute(task)
  }
}
```

### Specialized Agent Roles

- **@coder** - Code generation and refactoring
- **@reviewer** - Code quality, security, performance
- **@researcher** - Information gathering
- **@architect** - System design

### Orchestration Patterns

1. **Sequential Pipeline** - Chain of agents
2. **Parallel Fan-Out/Fan-In** - Concurrent execution with aggregation
3. **Event-Driven** - Kafka-style message passing
4. **Hierarchical** - Parent-child delegation

### Background Agent Implementation

```typescript
import { Worker } from 'worker_threads'

class BackgroundAgent {
  private workers: Map<string, Worker> = new Map()

  async executeInBackground(task: Task): Promise<TaskResult> {
    // Worker thread for non-blocking execution
    // Progress reporting via message passing
    // Cancellation support
    // Resource management with pool
  }
}
```

### Error Recovery

- **Circuit Breaker** for failing agents
- **Retry with exponential backoff**
- **Delegation to alternative agents**
- **State rollback from checkpoints**

---

## Voice Integration

### Speech-to-Text Options

| Service | Type | Latency | npm Package |
|---------|------|---------|-------------|
| **Groq Whisper** | Cloud | ~100ms | `groq-sdk` |
| **Deepgram** | Cloud streaming | Real-time | `@deepgram/sdk` |
| **whisper.cpp** | Local | Variable | `whisper-node` |
| **OpenAI Whisper** | Cloud | ~500ms | `openai` |

### Text-to-Speech Options

| Service | Type | Quality | npm Package |
|---------|------|---------|-------------|
| **ElevenLabs** | Cloud | Excellent | `@elevenlabs/elevenlabs-js` |
| **OpenAI TTS** | Cloud | Good | `openai` |
| **Piper** | Local | Good | subprocess |

### Wake Word Detection

```typescript
import { Porcupine } from '@picovoice/porcupine-node'

const porcupine = await Porcupine.create(
  accessKey,
  ['hey claude'], // Built-in keyword
  [0.5] // Sensitivity
)

// Process 16-bit PCM audio at 16kHz
const detected = porcupine.process(pcmData)
```

### Voice Pipeline Architecture

```
Microphone → VAD → Wake Word → STT → Agent → TTS → Speaker
                                 ↓
                            Tool Execution
```

### Key Packages

```json
{
  "@deepgram/sdk": "^4.11.2",
  "@elevenlabs/elevenlabs-js": "^2.30.0",
  "@picovoice/porcupine-node": "^3.0.0",
  "avr-vad": "^1.0.0",
  "groq-sdk": "^0.5.0",
  "node-record-lpcm16": "^0.2.1"
}
```

---

## Implementation Phases

### Phase 1: Foundation (Week 1-2)
- [ ] Initialize TypeScript project
- [ ] Define core interfaces in `src/core/interfaces/`
- [ ] Set up DI container (tsyringe)
- [ ] Build message bus (EventEmitter)
- [ ] Create error classes and logging

### Phase 2: Security Layer (Week 3)
- [ ] Pairing code system
- [ ] Prompt injection defense (40+ patterns)
- [ ] Secret leak detection
- [ ] Encrypted vault (XChaCha20-Poly1305)
- [ ] Command blocklist
- [ ] Execution approval gates

### Phase 3: Memory System (Week 4)
- [ ] SQLite store with FTS5 + sqlite-vec
- [ ] Hybrid RRF search engine
- [ ] Embedding providers (OpenAI, Ollama)
- [ ] Solution memory
- [ ] Document knowledge base
- [ ] Session auto-compaction

### Phase 4: Identity & Providers (Week 5)
- [ ] SOUL.md / IDENTITY.md parsing
- [ ] Agent profiles
- [ ] Dynamic behavior rules
- [ ] Claude, OpenAI, Gemini providers
- [ ] Ollama local provider
- [ ] Multi-provider failover

### Phase 5: Primary Channels (Week 6-7)
- [ ] Web Dashboard backend (Fastify + SSE + WS)
- [ ] React frontend with all panels
- [ ] Telegram bot (Telegraf)
- [ ] Channel base class

### Phase 6: Tools & Skills (Week 7-8)
- [ ] Built-in tools (shell, file, http, browser)
- [ ] Skill manifest schema
- [ ] Skill loader and registry
- [ ] MCP client (@modelcontextprotocol/sdk)
- [ ] Built-in skills (GitHub, summarizer, image-gen, TTS)

### Phase 7: Automation & Agents (Week 9-10)
- [ ] Cron scheduling
- [ ] Heartbeat system
- [ ] Webhook handler
- [ ] Agent orchestrator
- [ ] Subordinate agent spawning
- [ ] Background agent pool

### Phase 8: Additional Channels (Week 11)
- [ ] Slack (@slack/bolt)
- [ ] Email (IMAP/SMTP)
- [ ] Voice (Porcupine + Whisper + ElevenLabs)

### Phase 9: Polish (Week 12)
- [ ] Test suite (Vitest)
- [ ] Documentation
- [ ] Docker deployment
- [ ] Performance optimization

---

## Dependencies

### Core Runtime

```json
{
  "typescript": "^5.4",
  "tsyringe": "^4.8",
  "zod": "^3.22",
  "pino": "^8.19"
}
```

### Security

```json
{
  "@noble/ciphers": "^1.0",
  "@noble/hashes": "^1.0"
}
```

### Memory

```json
{
  "better-sqlite3": "^9.4",
  "sqlite-vec": "^0.1",
  "pdf-parse": "^1.1",
  "mammoth": "^1.6",
  "xlsx": "^0.18"
}
```

### LLM Providers

```json
{
  "@anthropic-ai/sdk": "^0.20",
  "openai": "^4.29",
  "@google/generative-ai": "^0.3",
  "ollama": "^0.5"
}
```

### Channels

```json
{
  "fastify": "^4.26",
  "ws": "^8.16",
  "telegraf": "^4.15",
  "@slack/bolt": "^3.17",
  "nodemailer": "^6.9"
}
```

### Tools

```json
{
  "playwright": "^1.42",
  "@modelcontextprotocol/sdk": "^1.0",
  "cron": "^3.1"
}
```

### Voice

```json
{
  "@deepgram/sdk": "^4.11.2",
  "@elevenlabs/elevenlabs-js": "^2.30.0",
  "@picovoice/porcupine-node": "^3.0.0",
  "groq-sdk": "^0.5.0"
}
```

### Frontend

```json
{
  "react": "^19.0",
  "@tanstack/react-query": "^5.0",
  "zustand": "^4.5",
  "tailwindcss": "^3.4",
  "recharts": "^2.10",
  "vis-network": "^9.1"
}
```

---

## What's Done vs What's Left

### COMPLETED

- [x] Project requirements gathered (41 features)
- [x] Reference repositories analyzed (10 repos)
- [x] Architecture designed (trait-based interfaces)
- [x] Security layer designed (6 features)
- [x] Memory system designed (hybrid search, solutions, documents)
- [x] Dashboard UI designed (Agent Zero/OpenClaw pattern)
- [x] Local LLM integration researched (Ollama, llama.cpp, etc.)
- [x] Multi-agent patterns researched (Agent Zero patterns)
- [x] Voice integration researched (Whisper, Porcupine, ElevenLabs)
- [x] Implementation plan created (9 phases, 12 weeks)
- [x] Dependencies identified
- [x] Directory structure defined

### TO DO (Implementation)

1. **Initialize Project**
   - Create TypeScript project structure
   - Set up build system (tsup)
   - Configure ESLint, Prettier

2. **Phase 1-9 Implementation**
   - Follow the implementation phases above
   - Start with security layer (security-first)
   - Build memory system
   - Implement channels
   - Add tools and skills
   - Multi-agent orchestration
   - Voice integration

3. **Testing & Documentation**
   - Unit tests (Vitest)
   - Integration tests
   - E2E tests (Playwright)
   - API documentation
   - User guide

---

## Quick Start Commands (For Implementation)

```bash
# Initialize project
mkdir fab_agent && cd fab_agent
npm init -y
npm install typescript tsx tsup @types/node -D
npx tsc --init

# Install core dependencies
npm install tsyringe zod pino reflect-metadata

# Install security
npm install @noble/ciphers @noble/hashes

# Install memory
npm install better-sqlite3 sqlite-vec

# Install providers
npm install @anthropic-ai/sdk openai ollama

# Install channels
npm install fastify ws telegraf

# Create directory structure
mkdir -p src/{core/{interfaces,types,errors},providers,channels/{telegram,web,slack,email,voice},security/{pairing,injection,leaks,approval,vault,blocklist},identity,memory/{stores,search,solutions,documents,session},tools/{builtin,skills,mcp},agents,scheduler,workspace,plugins,observability}
```

---

## Key Files to Create First

1. `src/core/interfaces/index.ts` - All interface definitions
2. `src/core/container.ts` - DI container setup
3. `src/core/message-bus.ts` - Event bus
4. `src/security/security.service.ts` - Security orchestration
5. `src/memory/stores/sqlite.store.ts` - Core memory implementation

---

*This document serves as the complete reference for the Fab_agent implementation. If context is compacted or a new agent takes over, start here.*
