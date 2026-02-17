# Summarizer Skill

Summarize text, documents, and conversations using Claude. Falls back to simple extractive summarization when no API key is configured.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | No | Anthropic API key for Claude (enables AI-powered summaries) |
| `OPENAI_API_KEY` | No | Reserved for future OpenAI fallback support |

When `ANTHROPIC_API_KEY` is not set, the skill falls back to returning the first 3 sentences of the input as an extractive summary.

## Available Actions

### `summarize_text`

Summarize a block of text.

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `text` | string | Yes | - | The text to summarize |
| `maxLength` | number | No | 150 | Target summary length in words |
| `style` | string | No | `paragraph` | One of: `paragraph`, `bullet_points`, `executive` |

Returns: `{ summary: string, style: string, wordCount: number }`

### `extract_key_points`

Extract the most important points from a block of text.

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `text` | string | Yes | - | The text to extract key points from |
| `maxPoints` | number | No | 5 | Maximum number of key points to return |

Returns: `{ keyPoints: string[] }`

### `summarize_conversation`

Summarize a conversation or chat history from an array of messages.

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `messages` | array | Yes | - | Array of `{ role: string, content: string }` objects |
| `focus` | string | No | - | Specific aspect to focus on in the summary |

Returns: `{ summary: string, messageCount: number }`

### `tldr`

Generate a single-sentence TL;DR for any text.

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `text` | string | Yes | - | The text to distill |

Returns: `{ tldr: string }`

## Model

Uses `claude-haiku-4-5-20251101` for cost-efficient summarization.
