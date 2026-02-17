# Fab_agent - Implementation Plan

> **For New Agents**: This is the actionable implementation plan. For full research context, see `RESEARCH-COMPLETE.md` in the same directory.

> **Last Updated**: 2026-02-17 (Phase 9 complete - ALL PHASES DONE)

---

## Current Status

| Phase | Status | Progress |
|-------|--------|----------|
| Phase 1: Foundation | ✅ COMPLETE | 100% |
| Phase 2: Security Layer | ✅ COMPLETE | 100% |
| Phase 3: Memory System | ✅ COMPLETE | 100% |
| Phase 4: Identity & Providers | ✅ COMPLETE | 100% |
| Phase 5: Primary Channels | ✅ COMPLETE | 100% |
| Phase 6: Tools & Skills | ✅ COMPLETE | 100% |
| Phase 7: Automation & Agents | ✅ COMPLETE | 100% |
| Phase 8: Additional Channels | ✅ COMPLETE | 100% |
| Phase 9: Polish | ✅ COMPLETE | 100% |

---

## Files Created

### Phase 1: Foundation ✅

```
src/
├── index.ts                      ✅ Entry point with all exports
├── core/
│   ├── index.ts                  ✅ Core module re-exports
│   ├── interfaces/
│   │   └── index.ts              ✅ All trait-based interfaces (1,161 lines)
│   ├── types/
│   │   └── index.ts              ✅ Shared types, enums, Zod schemas
│   ├── errors/
│   │   └── index.ts              ✅ Error classes and utilities
│   ├── container.ts              ✅ tsyringe DI container
│   └── message-bus.ts            ✅ Event-driven message bus
├── observability/
│   ├── index.ts                  ✅ Re-exports
│   └── logger.ts                 ✅ Pino logging with redaction
```

### Phase 2: Security Layer ✅

```
src/security/
├── index.ts                      ✅ Re-exports all security modules
├── security.service.ts           ✅ Main SecurityService (implements ISecurity)
├── injection/
│   ├── index.ts                  ✅ Re-exports
│   ├── patterns.ts               ✅ 40+ injection detection patterns
│   └── scanner.ts                ✅ InjectionScanner class
├── leaks/
│   ├── index.ts                  ✅ Re-exports
│   ├── patterns.ts               ✅ 49 secret detection patterns
│   └── scanner.ts                ✅ LeakScanner with entropy analysis
├── pairing/
│   ├── index.ts                  ✅ Re-exports
│   └── pairing.service.ts        ✅ 6-digit code auth with rate limiting
├── vault/
│   ├── index.ts                  ✅ Re-exports
│   └── vault.service.ts          ✅ XChaCha20-Poly1305 encryption
├── blocklist/
│   └── blocklist.service.ts      ✅ 36 dangerous command patterns
└── approval/
    └── approval.service.ts       ✅ Approval gates (read-only/supervised/full)
```

### Phase 3: Memory System ✅

```
src/memory/
├── index.ts                    ✅ Re-exports all memory submodules
├── stores/
│   ├── index.ts                ✅ Re-exports
│   ├── sqlite.store.ts         ✅ SQLite + FTS5 (implements IMemory from interfaces)
│   └── in-memory.store.ts      ✅ In-memory KV store (implements IMemory from container)
├── search/
│   ├── index.ts                ✅ Re-exports
│   ├── hybrid.search.ts        ✅ RRF fusion algorithm (k=60)
│   └── embedding.provider.ts   ✅ OpenAI/Ollama embeddings
├── solutions/
│   ├── index.ts                ✅ Re-exports
│   └── solution.memory.ts      ✅ Auto-save successful task completions
├── documents/
│   ├── index.ts                ✅ Re-exports
│   └── document.processor.ts   ✅ PDF, DOCX, XLSX chunking + knowledge base
└── session/
    ├── index.ts                ✅ Re-exports
    └── compaction.service.ts   ✅ Auto-compaction at 80% context
```

### Phase 7: Automation & Agents ✅

```
src/scheduler/
├── index.ts                      ✅ Re-exports all scheduler modules
├── cron.engine.ts                ✅ Lightweight cron parser (5-field), nextCronDate(), isValidCron()
├── heartbeat.service.ts          ✅ HeartbeatService — setInterval-based named heartbeats
├── webhook.handler.ts            ✅ WebhookHandler — named webhook registry with optional secrets
└── scheduler.service.ts          ✅ SchedulerService — implements IScheduler (cron/interval/once jobs)

src/agents/
├── index.ts                      ✅ Re-exports all agent modules
├── orchestrator.ts               ✅ AgentOrchestrator — full agentic loop, tool calling, conversations
└── agent-pool.ts                 ✅ AgentPool — persistent/ephemeral agents, background task queue
```

### Phase 8: Additional Channels ✅

```
src/channels/
├── slack/
│   ├── index.ts                  ✅ Re-exports
│   ├── types.ts                  ✅ SlackChannelOptionsSchema, SlackSession, RateLimitEntry
│   └── slack.channel.ts          ✅ @slack/bolt — Socket Mode/HTTP, events, app_mention, slash commands, rate limiting
├── email/
│   ├── index.ts                  ✅ Re-exports
│   ├── types.ts                  ✅ EmailChannelOptionsSchema, EmailSession, RateLimitEntry
│   └── email.channel.ts          ✅ IMAP polling + nodemailer SMTP, thread tracking, sender whitelist
└── voice/
    ├── index.ts                  ✅ Re-exports
    ├── types.ts                  ✅ VoiceChannelOptionsSchema, VoiceState
    └── voice.channel.ts          ✅ Porcupine wake word → Whisper STT → ElevenLabs TTS → playback
```

**Phase 8 Features:**
| Channel | Key Features |
|---------|-------------|
| Slack | Socket Mode (no public URL needed), HTTP mode, message/app_mention/command events, per-user rate limiting, admin DM notifications, message splitting at 3000 chars |
| Email | IMAP polling every 30s, SMTP replies, sender allowlist, In-Reply-To thread tracking, UID dedup, per-sender rate limiting |
| Voice | Wake word detection (Porcupine), STT via Whisper API, TTS via ElevenLabs, `afplay`/`aplay` playback, idle→listening→processing→speaking state machine, `processAudio(Buffer)` for testing |

---

### Phase 6: Tools & Skills ✅

```
src/tools/
├── index.ts                      ✅ Tools module re-exports (Phase 6 entry point)
├── base/
│   ├── index.ts                  ✅ Re-exports
│   ├── base-tool.ts              ✅ Abstract BaseTool class with validation + error handling
│   └── tool-registry.ts          ✅ Global ToolRegistry (register, list, getAvailable)
├── builtin/
│   ├── index.ts                  ✅ Re-exports all built-in tools
│   ├── shell.tool.ts             ✅ ShellTool — shell execution with blocklist integration
│   ├── file.tool.ts              ✅ FileTool — sandboxed file ops (read/write/list/glob/delete)
│   ├── http.tool.ts              ✅ HttpTool — HTTP requests with domain allowlisting
│   └── browser.tool.ts           ✅ BrowserTool — Playwright automation (goto/screenshot/click/eval)
├── skills/
│   ├── index.ts                  ✅ Re-exports
│   ├── manifest.ts               ✅ Zod schemas: SkillManifestSchema, SkillActionSchema
│   ├── skill-tool.ts             ✅ SkillTool wrapper — dynamically loads + calls skill entrypoints
│   └── loader.ts                 ✅ SkillLoader — discovers YAML/JSON manifests from directory
└── mcp/
    ├── index.ts                  ✅ Re-exports
    ├── client.ts                 ✅ MCPClient — connects to MCP servers via stdio transport
    └── mcp-tool.ts               ✅ MCPTool wrapper — bridges MCP tools to ITool interface

skills/
├── github/
│   ├── manifest.yaml             ✅ 6 actions: list_repos, get_repo, list_issues, create_issue, list_prs, get_file
│   ├── github.skill.ts           ✅ GitHub REST API v2022-11-28 via native fetch
│   └── README.md                 ✅ Usage docs
├── summarizer/
│   ├── manifest.yaml             ✅ 4 actions: summarize_text, extract_key_points, summarize_conversation, tldr
│   ├── summarizer.skill.ts       ✅ Claude Haiku + extractive fallback
│   └── README.md                 ✅ Usage docs
└── image-gen/
    ├── manifest.yaml             ✅ 3 actions: generate_image, generate_variations, describe_image
    ├── image-gen.skill.ts        ✅ DALL-E 3 generation + Claude/GPT-4o vision description
    └── README.md                 ✅ Usage docs
```

---

## Quick Start (For New Agents)

```bash
cd /Users/fabian/Desktop/02_Current\ Projects/01_Apps/Fab_agent

# Verify build
npm run typecheck

# Run in development
npm run dev
```

---

## Project Overview

**Goal**: TypeScript/Node.js AI agent framework
**Channels**: Web Dashboard + Telegram
**Features**: 41 total (see `my-framework-ingredients.md`)
**Architecture**: Trait-based modularity (ZeroClaw pattern)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         FAB_AGENT CORE                               │
├─────────────────────────────────────────────────────────────────────┤
│  Gateway Layer          │ Web Dashboard, Telegram, Slack, Email     │
│  Security Layer         │ ✅ Pairing, Injection Defense, Vault, Gates│
│  Agent Core            │ Orchestrator, Identity, Multi-Agent Pool   │
│  Provider Layer        │ Claude, GPT, Gemini, Local LLM, Failover   │
│  Tool Layer            │ Registry, MCP, Skills, Built-in Tools      │
│  Memory Layer          │ Hybrid Search, Solutions, Documents        │
│  Scheduler Layer       │ Cron, Heartbeat, Webhooks                  │
│  Workspace Layer       │ Per-project isolation (SOUL.md pattern)    │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Implementation Phases

### Phase 1: Foundation ✅ COMPLETE

- [x] Initialize TypeScript project (tsconfig.json, package.json)
- [x] Define core interfaces (8 main interfaces + factories/registries)
- [x] Set up DI container (tsyringe) with tokens and lifecycle management
- [x] Build message bus (EventEmitter with middleware, wildcards, request-response)
- [x] Create error classes (FabAgentError + 11 specific error types)
- [x] Set up logging (pino with pretty printing, redaction, component loggers)
- [x] Create shared types (enums, branded types, Result<T,E>, Zod schemas)
- [x] Wire up entry point (src/index.ts)

---

### Phase 2: Security Layer ✅ COMPLETE

- [x] Pairing code system (6-digit, time-limited, rate-limited)
- [x] Prompt injection defense (40+ patterns across 9 categories)
- [x] Secret leak detection (49 patterns + entropy analysis)
- [x] Encrypted vault (XChaCha20-Poly1305 via @noble/ciphers)
- [x] Command blocklist (36 patterns across 5 categories)
- [x] Execution approval gates (read-only/supervised/full autonomy)
- [x] Main SecurityService orchestrating all sub-services

**Security Features Implemented:**
| Feature | Patterns/Details |
|---------|-----------------|
| Injection Defense | 40+ patterns: instruction injection, role manipulation, delimiter attacks, encoding, jailbreaks |
| Leak Detection | 49 patterns: API keys (16), passwords (3), tokens (13), private keys (8), connection strings (6) |
| Pairing | 6-digit codes, SHA-256 hashed, 5 attempts max, 15-min rate limit window |
| Vault | XChaCha20-Poly1305, PBKDF2 100k iterations, boundary injection for prompts |
| Blocklist | 36 patterns: destructive (10), system mod (8), network (11), injection (6), path traversal (6) |
| Approval | 3 levels, timeout handling, event emission, batch processing |

---

### Phase 3: Memory System ✅ COMPLETE

- [x] SQLite store with FTS5 + sqlite-vec
- [x] Hybrid RRF search engine (k=60)
- [x] Embedding providers (OpenAI, Ollama)
- [x] Solution memory (auto-save successes)
- [x] Document knowledge base (PDF, DOCX, XLSX)
- [x] Session auto-compaction

**Files to create:**
```
src/memory/
├── index.ts                    # Re-exports
├── stores/
│   └── sqlite.store.ts         # SQLite + FTS5 + sqlite-vec (implements IMemory)
├── search/
│   ├── hybrid.search.ts        # RRF fusion algorithm
│   └── embedding.provider.ts   # OpenAI/Ollama embeddings
├── solutions/
│   └── solution.memory.ts      # Auto-save successful task completions
├── documents/
│   └── document.processor.ts   # PDF, DOCX, XLSX chunking
└── session/
    └── compaction.service.ts   # Auto-compaction at 80% context
```

**Dependencies to install:**
```bash
npm install better-sqlite3 @types/better-sqlite3 sqlite-vec pdf-parse mammoth xlsx
```

---

### Phase 4: Identity & Providers ✅ COMPLETE

- [x] SOUL.md / IDENTITY.md parsing (SoulParser + SoulLoader)
- [x] Agent profiles (developer, researcher, writer, assistant, analyst)
- [x] IdentityService with profile + soul file merging
- [x] Claude provider (Anthropic SDK, streaming, function calling, vision)
- [x] OpenAI provider (GPT-4o, streaming, function calling, embeddings)
- [x] Gemini provider (Google AI, streaming, function calling, embeddings)
- [x] Ollama local provider (streaming, local embeddings, model listing)
- [x] Multi-provider failover manager (circuit breaker, health checks, priority routing)

**Dependencies to install:**
```bash
npm install @anthropic-ai/sdk openai @google/generative-ai ollama
```

---

**Phase 4 Files Created:**
```
src/
├── identity/
│   ├── index.ts                ✅ Re-exports
│   ├── soul.parser.ts          ✅ SOUL.md/IDENTITY.md parser + SoulLoader
│   ├── profiles.ts             ✅ 5 built-in profiles + ProfileRegistry
│   └── identity.service.ts     ✅ IdentityService (merge soul + profile → system prompt)
├── providers/
│   ├── index.ts                ✅ Re-exports
│   ├── claude.provider.ts      ✅ Anthropic Claude (stream, tools, vision, ext-thinking)
│   ├── openai.provider.ts      ✅ OpenAI/compatible (stream, tools, vision, embeddings)
│   ├── gemini.provider.ts      ✅ Google Gemini (stream, tools, vision, embeddings)
│   ├── ollama.provider.ts      ✅ Ollama local (stream, embeddings, model listing)
│   └── failover.manager.ts     ✅ IProviderFactory + circuit breaker + health checks
```

---

### Phase 5: Primary Channels ✅ COMPLETE

- [x] Web Dashboard backend (Fastify + SSE + WS)
- [x] React frontend (all panels)
- [x] Telegram bot (Telegraf)

**Dependencies installed:**
```bash
npm install fastify @fastify/websocket @fastify/cors @fastify/static ws @types/ws telegraf
# React frontend (web/):
npm install @tanstack/react-query zustand axios eventsource-parser
npm install -D tailwindcss @tailwindcss/vite
```

**Phase 5 Files Created:**
```
src/channels/
├── web/
│   ├── index.ts              ✅ Re-exports
│   ├── types.ts              ✅ WebChannelOptions, WebClient, SSEEvent, WebSocketMessage (Zod)
│   └── web.channel.ts        ✅ Fastify server — REST, SSE, WebSocket, auth, rate limiting
└── telegram/
    ├── index.ts              ✅ Re-exports
    ├── types.ts              ✅ TelegramChannelOptions, TelegramSession, PairingState (Zod)
    └── telegram.channel.ts   ✅ Telegraf bot — pairing, commands, attachments, rate limiting

web/                          ✅ Vite + React + TypeScript + Tailwind CSS dark dashboard
├── src/
│   ├── types.ts              ✅ Message, AgentStatus, MemoryEntry, PanelType
│   ├── store.ts              ✅ Zustand store (messages, panel, status, connection)
│   ├── api.ts                ✅ Axios client — REST, SSE streaming, memory search
│   ├── App.tsx               ✅ Layout, WebSocket manager, health polling
│   ├── main.tsx              ✅ Entry point with QueryClientProvider
│   └── components/
│       ├── ChatPanel.tsx     ✅ Streaming chat, markdown, auto-scroll, clear
│       ├── MemoryPanel.tsx   ✅ Debounced search, type badges, entry list
│       ├── SettingsPanel.tsx ✅ API URL, user ID, connection status, version
│       └── Sidebar.tsx       ✅ Nav, status dot (green/yellow/red), agent status
```

**Web Channel endpoints:**
| Method | Path | Description |
|--------|------|-------------|
| POST | /api/chat | Send message |
| GET | /api/chat/stream | SSE streaming |
| GET | /api/health | Health check |
| GET | /api/status | Agent status |
| GET | /api/memory/search?q= | Memory search |
| WS | /ws | Bidirectional real-time |

**Telegram commands:**
| Command | Description |
|---------|-------------|
| /start | Welcome + pairing prompt |
| /help | Help text |
| /status | Agent status |
| /memory | Recent memory entries |
| /clear | Clear chat history |

---

### Phase 6: Tools & Skills ✅ COMPLETE

- [x] Built-in tools (shell, file, http, browser)
- [x] Skill manifest and loader
- [x] MCP client (@modelcontextprotocol/sdk)
- [x] Wire up index files and update main exports

---

### Phase 7: Automation & Agents ✅ COMPLETE

- [x] Cron scheduling (5-field parser, nextCronDate, macros @hourly/@daily etc.)
- [x] Heartbeat system (named heartbeats, setInterval, manual trigger)
- [x] Webhook handler (named registry, optional secrets, invoke by name)
- [x] Multi-agent orchestrator (agentic loop, tool calling, conversation history)
- [x] Background agent pool (spawn/terminate/delegate, ephemeral agents, background tasks)

---

### Phase 8: Additional Channels ✅ COMPLETE

- [x] Slack (@slack/bolt) — Socket Mode + HTTP, events, app_mention, slash commands, rate limiting, admin notifications
- [x] Email (IMAP/SMTP) — IMAP polling (30s), nodemailer SMTP, sender whitelist, thread tracking, rate limiting
- [x] Voice (Porcupine + Whisper + ElevenLabs) — wake word, STT, TTS, macOS/Linux playback, state machine (idle/listening/processing/speaking)

---

### Phase 9: Polish ✅ COMPLETE

- [x] Test suite (Vitest) — 383 tests, 13 test files, core modules >80% coverage
- [x] Documentation — TypeDoc API generation, channel usage guides
- [x] Docker deployment — Multi-stage Dockerfile, docker-compose.yml, .env.example

**Phase 9 Files Created:**
```
# Testing Infrastructure
vitest.config.ts              ✅ ESM support, path aliases, coverage config (80% target)
vitest.setup.ts               ✅ reflect-metadata import for tsyringe DI

# Test Files (13 files, 383 tests)
src/core/message-bus.test.ts                    ✅ MessageBus pub/sub, wildcards, middleware
src/memory/stores/in-memory.store.test.ts       ✅ InMemoryKVStore CRUD, TTL, tags
src/memory/search/hybrid.search.test.ts         ✅ HybridSearch cosine similarity, RRF
src/memory/session/compaction.service.test.ts   ✅ CompactionService session management
src/security/injection/scanner.test.ts          ✅ InjectionScanner pattern detection
src/security/leaks/scanner.test.ts              ✅ LeakScanner secret detection, entropy
src/security/pairing/pairing.service.test.ts    ✅ PairingService code generation/validation
src/security/vault/vault.service.test.ts        ✅ VaultService XChaCha20 encrypt/decrypt
src/security/blocklist/blocklist.service.test.ts ✅ BlocklistService command blocking
src/scheduler/cron.engine.test.ts               ✅ Cron parsing, nextCronDate, isValidCron
src/scheduler/heartbeat.service.test.ts         ✅ HeartbeatService start/stop/trigger
src/scheduler/webhook.handler.test.ts           ✅ WebhookHandler register/invoke
src/scheduler/scheduler.service.test.ts         ✅ SchedulerService job scheduling

# Documentation
typedoc.json                  ✅ TypeDoc configuration
docs/README.md                ✅ Project overview, quick start, architecture
docs/channels/web.md          ✅ WebChannel REST/SSE/WebSocket guide
docs/channels/telegram.md     ✅ TelegramChannel bot setup, pairing
docs/channels/slack.md        ✅ SlackChannel Socket Mode/HTTP guide
docs/channels/email.md        ✅ EmailChannel IMAP/SMTP setup
docs/channels/voice.md        ✅ VoiceChannel wake word, STT/TTS
docs/api/                     ✅ Generated TypeDoc API documentation

# Docker Deployment
Dockerfile                    ✅ Multi-stage build (deps → builder → production)
docker-compose.yml            ✅ Service config, volumes, health checks
.env.example                  ✅ All environment variables documented
.dockerignore                 ✅ Excludes node_modules, dist, .env, etc.
```

**Test Coverage by Module:**
| Module | Coverage | Tests |
|--------|----------|-------|
| Security/Pairing | 99.32% | 32 |
| Security/Vault | 97.67% | 34 |
| Security/Blocklist | 98.91% | 24 |
| Security/Injection | 86.25% | 28 |
| Security/Leaks | 87.09% | 31 |
| Scheduler | 91.90% | 84 |
| Memory/Stores | 87.87% | 52 |
| Memory/Session | 87.76% | 28 |
| Core/MessageBus | 82.22% | 70 |

---

## Directory Structure

```
fab_agent/
├── src/
│   ├── index.ts                     # ✅ Entry point
│   ├── core/
│   │   ├── interfaces/              # ✅ IProvider, IChannel, IMemory, etc.
│   │   ├── types/                   # ✅ Shared types
│   │   ├── errors/                  # ✅ Error classes
│   │   ├── container.ts             # ✅ tsyringe DI
│   │   ├── message-bus.ts           # ✅ EventEmitter
│   │   └── index.ts                 # ✅ Re-exports
│   ├── security/                    # ✅ COMPLETE
│   │   ├── injection/               # ✅ 40+ patterns
│   │   ├── leaks/                   # ✅ 49 patterns + entropy
│   │   ├── pairing/                 # ✅ 6-digit codes
│   │   ├── vault/                   # ✅ XChaCha20-Poly1305
│   │   ├── blocklist/               # ✅ 36 dangerous commands
│   │   ├── approval/                # ✅ 3-level gates
│   │   └── security.service.ts      # ✅ Orchestrator
│   ├── providers/                   # Claude, OpenAI, Ollama, failover
│   ├── channels/                    # telegram/, web/, slack/, email/, voice/
│   ├── identity/                    # SOUL.md parsing, profiles
│   ├── memory/                      # stores/, search/, solutions/, documents/, session/
│   ├── tools/                       # builtin/, skills/, mcp/
│   ├── agents/                      # ✅ orchestrator, pool (Phase 7)
│   ├── scheduler/                   # ✅ cron, heartbeat, webhooks (Phase 7)
│   ├── workspace/                   # project isolation
│   ├── plugins/                     # SDK for extensions
│   └── observability/               # ✅ Logging
├── web/                             # React dashboard
├── workspaces/                      # Per-project data
├── skills/                          # User-installed skills
├── plugins/                         # User-installed plugins
└── data/                            # SQLite, documents
```

---

## Dependencies Installed

```json
{
  "typescript": "^5.9.3",
  "tsyringe": "^4.10.0",
  "zod": "^4.3.6",
  "pino": "^10.3.1",
  "pino-pretty": "^13.1.3",
  "reflect-metadata": "^0.2.2",
  "@noble/ciphers": "^2.1.1",
  "@noble/hashes": "^2.0.1"
}
```

---

## Reference Documents

| Document | Purpose |
|----------|---------|
| `RESEARCH-COMPLETE.md` | Full research details, code examples, all analysis |
| `IMPLEMENTATION-PLAN.md` | This file - actionable checklist |
| `my-framework-ingredients.md` | Original 41 feature requirements |

---

## Notes for Next Agent

### 🎉 ALL PHASES COMPLETE

The Fab_agent framework is now fully implemented with all 9 phases complete.

### Quick Start Commands

```bash
cd /Users/fabian/Desktop/02_Current\ Projects/01_Apps/Fab_agent

# Verify everything works
npm run typecheck          # TypeScript compilation check
npm test                   # Run all 383 tests
npm run test:coverage      # Run tests with coverage report
npm run docs               # Generate API documentation

# Development
npm run dev                # Start in development mode
cd web && npm run dev      # Start React dashboard

# Docker Deployment
cp .env.example .env       # Copy and configure environment
docker-compose up -d       # Build and start container
docker-compose logs -f     # View logs
```

### Framework Ready To Use

1. **All 5 channels** - `WebChannel`, `TelegramChannel`, `SlackChannel`, `EmailChannel`, `VoiceChannel`
2. **4 LLM providers** - Claude, OpenAI, Gemini, Ollama with failover
3. **Security** - Injection defense, leak detection, pairing, vault, blocklist, approval gates
4. **Memory** - SQLite + FTS5, hybrid search (RRF), embeddings, document processing
5. **Tools** - Shell, file, HTTP, browser + MCP client + skill loader
6. **Agents** - Orchestrator (agentic loop) + AgentPool (multi-agent)
7. **Scheduler** - Cron jobs, heartbeats, webhooks
8. **Identity** - SOUL.md parsing, profiles
9. **Tests** - 383 tests with >80% coverage on core modules
10. **Docs** - TypeDoc API + channel usage guides
11. **Docker** - Multi-stage build, compose, health checks

### Environment Variables

See `.env.example` for all required variables:
- LLM API keys (ANTHROPIC_API_KEY, OPENAI_API_KEY, etc.)
- Channel tokens (TELEGRAM_BOT_TOKEN, SLACK_BOT_TOKEN, etc.)
- Email config (IMAP_*, SMTP_*)
- Voice (PICOVOICE_ACCESS_KEY, ELEVENLABS_API_KEY)
- Security (VAULT_MASTER_PASSWORD)

---

*Based on: OpenClaw, ZeroClaw, NanoClaw, NanoBot, PicoClaw, IronClaw, TinyClaw, Agent Zero, SafeClaw*
