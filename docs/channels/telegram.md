# Telegram Channel

The Telegram Channel enables bot-based communication through the Telegram messaging platform using the Telegraf library with long polling mode.

## Overview

- **Bot Integration**: Uses Telegraf for Telegram Bot API
- **Pairing Flow**: 6-digit code authentication for security
- **Attachments**: Supports photos and documents
- **Admin Notifications**: Optional admin chat for status updates

## Configuration

```typescript
import { TelegramChannel, registerChannel } from 'fab_agent'

const telegramChannel = new TelegramChannel()

await telegramChannel.initialize({
  type: 'telegram',
  enabled: true,
  credentials: {
    botToken: 'YOUR_BOT_TOKEN_FROM_BOTFATHER',
  },
  options: {
    allowedChatIds: [123456789, 987654321],  // Optional: restrict to specific chats
    adminChatId: 123456789,                   // Optional: admin notifications
    maxMessageLength: 4096,                   // Max message length before splitting
  },
})

await telegramChannel.start()
```

### Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `botToken` | `string` | - | **Required.** Telegram bot token from BotFather |
| `webhookUrl` | `string` | - | Optional webhook URL (uses long polling if not set) |
| `allowedChatIds` | `number[]` | - | List of allowed chat IDs (empty = allow all) |
| `adminChatId` | `number` | - | Chat ID for admin notifications |
| `maxMessageLength` | `number` | `4096` | Max message length before splitting |

## Getting a Bot Token

1. Open Telegram and search for [@BotFather](https://t.me/BotFather)
2. Send `/newbot` and follow the prompts
3. Copy the token provided (format: `123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11`)

## Bot Commands

The channel registers the following commands:

| Command | Description |
|---------|-------------|
| `/start` | Start or reconnect to the agent |
| `/help` | Show available commands |
| `/status` | Show current agent status |
| `/memory` | Show memory usage hint |
| `/clear` | Clear conversation history |

## Pairing Flow

For security, new chats must complete a pairing flow:

```
User: /start
Bot: Welcome to Fab Agent!
     To get started, please enter your 6-digit pairing code:

User: 123456
Bot: Successfully paired! You can now send messages to the agent.
     Type /help to see available commands.
```

### Pairing Configuration

- Codes expire after 5 minutes
- Maximum 5 failed attempts per session
- Codes must match regex: `/^\d{6}$/`

### Generating Pairing Codes

Pairing codes are validated through message handlers. Implement code generation:

```typescript
// Generate a pairing code
function generatePairingCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString()
}

// Store codes in your database/memory
const pairingCodes = new Map<string, { userId: string; expiresAt: Date }>()

// Register handler to validate codes
telegramChannel.onMessage(async (message) => {
  if (message.metadata?.isPairingAttempt) {
    const code = message.metadata.pairingCode as string
    const stored = pairingCodes.get(code)

    if (stored && stored.expiresAt > new Date()) {
      // Code is valid - user is now paired
      pairingCodes.delete(code)
      return
    }
    // Invalid code handling is automatic
  }

  // Regular message handling
  const response = await processMessage(message.content)
  await telegramChannel.send({
    channelId: message.channelId,
    userId: message.userId,
    content: response,
  })
})
```

## Message Handling

### Text Messages

```typescript
telegramChannel.onMessage(async (message) => {
  console.log({
    id: message.id,
    chatId: message.channelId,     // Telegram chat ID as string
    userId: message.userId,         // Telegram user ID as string
    userName: message.userName,     // Telegram username (without @)
    content: message.content,
    replyTo: message.replyTo,       // Reply-to message ID if any
  })

  await telegramChannel.send({
    channelId: message.channelId,
    userId: message.userId,
    content: 'Response from agent',
  })
})
```

### Photo Attachments

```typescript
telegramChannel.onMessage(async (message) => {
  if (message.attachments?.length) {
    for (const attachment of message.attachments) {
      if (attachment.type === 'photo') {
        // attachment.data contains the Telegram file_id
        const fileId = attachment.data

        // Download using Telegram API
        // const fileUrl = await bot.telegram.getFileLink(fileId)
      }
    }
  }
})
```

Attachment structure:

```typescript
interface Attachment {
  type: 'photo' | 'document'
  data: string              // Telegram file_id
  mimeType: string          // e.g., 'image/jpeg'
  filename?: string         // For documents
}
```

### Document Attachments

```typescript
if (attachment.type === 'document') {
  console.log({
    fileId: attachment.data,
    mimeType: attachment.mimeType,       // e.g., 'application/pdf'
    filename: attachment.filename,        // e.g., 'report.pdf'
  })
}
```

## Sending Messages

### Basic Message

```typescript
await telegramChannel.send({
  channelId: '123456789',  // Telegram chat ID
  userId: '987654321',      // Telegram user ID
  content: 'Hello from Fab_agent!',
})
```

### Markdown Formatting

Messages are sent with Markdown parse mode by default:

```typescript
await telegramChannel.send({
  channelId: chatId,
  userId: userId,
  content: `*Bold text*
_Italic text_
\`Inline code\`
\`\`\`
Code block
\`\`\`
[Link text](https://example.com)`,
})
```

### Long Messages

Messages exceeding `maxMessageLength` (default 4096) are automatically split at newline boundaries:

```typescript
// This will be split into multiple messages if needed
await telegramChannel.send({
  channelId: chatId,
  userId: userId,
  content: veryLongContent,  // Will be split automatically
})
```

## Access Control

### Restricting to Specific Chats

```typescript
await telegramChannel.initialize({
  // ...
  options: {
    allowedChatIds: [
      123456789,   // User chat ID
      -987654321,  // Group chat ID (negative for groups)
    ],
  },
})
```

Users not in `allowedChatIds` receive: "Access denied. This bot is restricted to authorized users."

### Admin Notifications

```typescript
await telegramChannel.initialize({
  // ...
  options: {
    adminChatId: 123456789,
  },
})
```

Admin receives notifications for:
- Agent startup: "Agent started and ready to receive messages."
- New user pairing: "New user paired: @username (chat 123456789)"
- Agent shutdown: "Agent is shutting down."

## Rate Limiting

Built-in rate limiting protects against spam:

- **Limit**: 20 messages per minute per chat
- **Window**: 60 seconds (sliding window)

When exceeded: "Too many messages. Please wait a moment before sending more."

## Error Handling

The channel includes graceful error handling:

```typescript
// Automatic Markdown fallback
// If Markdown parsing fails, message is re-sent as plain text

// Error logging
// All errors are logged via the observability logger

// Connection handling
// Graceful shutdown on SIGINT/SIGTERM
```

## Complete Example

```typescript
import { TelegramChannel, setupContainer } from 'fab_agent'

async function main() {
  await setupContainer()

  const telegram = new TelegramChannel()

  await telegram.initialize({
    type: 'telegram',
    enabled: true,
    credentials: {
      botToken: process.env.TELEGRAM_BOT_TOKEN!,
    },
    options: {
      adminChatId: parseInt(process.env.TELEGRAM_ADMIN_CHAT_ID!),
      allowedChatIds: process.env.TELEGRAM_ALLOWED_CHATS
        ?.split(',')
        .map(Number) ?? [],
    },
  })

  telegram.onMessage(async (message) => {
    // Skip pairing messages (handled internally)
    if (message.metadata?.isPairingAttempt) return

    console.log(`[${message.userName}]: ${message.content}`)

    // Process with your agent logic
    const response = await yourAgentProcess(message.content)

    await telegram.send({
      channelId: message.channelId,
      userId: message.userId,
      content: response,
    })
  })

  await telegram.start()
  console.log('Telegram bot is running!')
}

main().catch(console.error)
```

## Environment Variables

```bash
TELEGRAM_BOT_TOKEN=123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11
TELEGRAM_ADMIN_CHAT_ID=123456789
TELEGRAM_ALLOWED_CHATS=123456789,987654321
```
