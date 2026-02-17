# Slack Channel

The Slack Channel enables bot communication through Slack workspaces using the @slack/bolt library with Socket Mode or HTTP event handling.

## Overview

- **Socket Mode**: WebSocket connection (no public URL needed)
- **HTTP Mode**: Traditional webhook-based events
- **Event Types**: Messages, @mentions, slash commands
- **Access Control**: User-based restrictions and admin notifications

## Configuration

### Socket Mode (Recommended)

```typescript
import { SlackChannel, registerChannel } from 'fab_agent'

const slackChannel = new SlackChannel()

await slackChannel.initialize({
  type: 'slack',
  enabled: true,
  credentials: {
    signingSecret: 'YOUR_SIGNING_SECRET',
    botToken: 'xoxb-YOUR-BOT-TOKEN',
    appToken: 'xapp-YOUR-APP-TOKEN',  // Required for Socket Mode
  },
  options: {
    socketMode: true,                    // Use Socket Mode (default)
    allowedUserIds: ['U12345678'],       // Optional: restrict to specific users
    adminUserId: 'U12345678',            // Optional: admin for notifications
    maxMessageLength: 3000,              // Max message length before splitting
    rateLimitPerMinute: 20,              // Rate limit per user
  },
})

await slackChannel.start()
```

### HTTP Mode

```typescript
await slackChannel.initialize({
  type: 'slack',
  enabled: true,
  credentials: {
    signingSecret: 'YOUR_SIGNING_SECRET',
    botToken: 'xoxb-YOUR-BOT-TOKEN',
    // No appToken needed for HTTP mode
  },
  options: {
    socketMode: false,
    port: 3001,                          // HTTP server port
  },
})
```

### Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `signingSecret` | `string` | - | **Required.** Slack signing secret |
| `botToken` | `string` | - | **Required.** Bot token (xoxb-...) |
| `appToken` | `string` | - | App token (xapp-...) for Socket Mode |
| `socketMode` | `boolean` | `true` | Use Socket Mode vs HTTP |
| `port` | `number` | `3001` | HTTP port when not using Socket Mode |
| `allowedUserIds` | `string[]` | - | Allowed user IDs (empty = all) |
| `adminUserId` | `string` | - | User ID for admin notifications |
| `maxMessageLength` | `number` | `3000` | Max message length before splitting |
| `rateLimitPerMinute` | `number` | `20` | Max messages per user per minute |

## Slack App Setup

### 1. Create Slack App

1. Go to [api.slack.com/apps](https://api.slack.com/apps)
2. Click "Create New App" > "From scratch"
3. Enter app name and select workspace

### 2. Configure OAuth & Permissions

Add these Bot Token Scopes:
- `chat:write` - Send messages
- `channels:history` - Read channel messages
- `groups:history` - Read private channel messages
- `im:history` - Read DM messages
- `mpim:history` - Read group DM messages
- `app_mentions:read` - React to @mentions
- `commands` - Handle slash commands

### 3. Enable Socket Mode (Recommended)

1. Go to "Socket Mode" in sidebar
2. Toggle "Enable Socket Mode"
3. Create an App-Level Token with `connections:write` scope
4. Copy the `xapp-...` token

### 4. Subscribe to Events

In "Event Subscriptions":
- Enable Events
- Subscribe to bot events:
  - `message.channels`
  - `message.groups`
  - `message.im`
  - `message.mpim`
  - `app_mention`

### 5. Create Slash Command (Optional)

In "Slash Commands":
- Create `/agent` command
- Set request URL (for HTTP mode) or leave empty (Socket Mode)

### 6. Install App

- Go to "Install App"
- Click "Install to Workspace"
- Copy the Bot User OAuth Token (`xoxb-...`)

## Event Handling

### Direct Messages & Channel Messages

```typescript
slackChannel.onMessage(async (message) => {
  console.log({
    id: message.id,
    channelId: message.channelId,     // Slack channel/DM ID
    userId: message.userId,            // Slack user ID
    userName: message.userName,
    content: message.content,
    metadata: {
      teamId: message.metadata?.teamId,
      threadTs: message.metadata?.threadTs,  // Thread timestamp
      ts: message.metadata?.ts,              // Message timestamp
    },
  })

  await slackChannel.send({
    channelId: message.channelId,
    userId: message.userId,
    content: 'Response from Fab_agent!',
  })
})
```

### @Mentions

When the bot is mentioned (`@bot-name`):

```typescript
slackChannel.onMessage(async (message) => {
  if (message.metadata?.isMention) {
    // Handle @mention
    console.log('Bot was mentioned:', message.content)
  }
})
```

### Slash Commands

The `/agent` command:

```
/agent help
/agent status
/agent [your query]
```

```typescript
slackChannel.onMessage(async (message) => {
  if (message.metadata?.isSlashCommand) {
    console.log({
      command: message.metadata.command,  // '/agent'
      args: message.content,              // Command arguments
    })
  }
})
```

## Sending Messages

### Basic Message

```typescript
await slackChannel.send({
  channelId: 'C1234567890',  // Channel or DM ID
  userId: 'U1234567890',
  content: 'Hello from Fab_agent!',
})
```

### Slack Formatting

```typescript
await slackChannel.send({
  channelId: channelId,
  userId: userId,
  content: `*Bold text*
_Italic text_
~Strikethrough~
\`Inline code\`
\`\`\`
Code block
\`\`\`
<https://example.com|Link text>
<@U1234567890> - Mention user
<#C1234567890> - Link to channel`,
})
```

### Long Messages

Messages exceeding `maxMessageLength` (default 3000) are automatically split:

```typescript
await slackChannel.send({
  channelId: channelId,
  userId: userId,
  content: veryLongContent,  // Auto-split at newlines
})
```

## Access Control

### User Restrictions

```typescript
await slackChannel.initialize({
  // ...
  options: {
    allowedUserIds: [
      'U12345678',  // Alice
      'U87654321',  // Bob
    ],
  },
})
```

Unauthorized users:
- Messages are silently dropped
- Slash commands receive: "Access denied. You are not authorized to use this command."

### Admin Notifications

```typescript
await slackChannel.initialize({
  options: {
    adminUserId: 'U12345678',
  },
})
```

Admin receives:
- "[Admin] Agent started and ready to receive messages."
- "[Admin] Agent is shutting down."

## Rate Limiting

Per-user rate limiting:

- **Default**: 20 messages per minute
- **Window**: 60 seconds (sliding window)

```typescript
options: {
  rateLimitPerMinute: 30,  // Custom limit
}
```

## Thread Support

Reply in threads using the thread timestamp:

```typescript
slackChannel.onMessage(async (message) => {
  const threadTs = message.metadata?.threadTs || message.metadata?.ts

  // Your response will be in the thread
  await slackChannel.send({
    channelId: message.channelId,
    userId: message.userId,
    content: 'Reply in thread',
    // Note: Thread replies need to be handled at the Slack API level
  })
})
```

## Complete Example

```typescript
import { SlackChannel, setupContainer } from 'fab_agent'

async function main() {
  await setupContainer()

  const slack = new SlackChannel()

  await slack.initialize({
    type: 'slack',
    enabled: true,
    credentials: {
      signingSecret: process.env.SLACK_SIGNING_SECRET!,
      botToken: process.env.SLACK_BOT_TOKEN!,
      appToken: process.env.SLACK_APP_TOKEN!,
    },
    options: {
      socketMode: true,
      adminUserId: process.env.SLACK_ADMIN_USER_ID,
      rateLimitPerMinute: 20,
    },
  })

  slack.onMessage(async (message) => {
    // Log incoming message
    console.log(`[${message.userName}]: ${message.content}`)

    // Check for slash command
    if (message.metadata?.isSlashCommand) {
      const args = message.content.trim()

      if (args === 'help') {
        await slack.send({
          channelId: message.channelId,
          userId: message.userId,
          content: 'Available commands: help, status, [query]',
        })
        return
      }
    }

    // Process with agent
    const response = await yourAgentProcess(message.content)

    await slack.send({
      channelId: message.channelId,
      userId: message.userId,
      content: response,
    })
  })

  await slack.start()
  console.log('Slack bot is running!')
}

main().catch(console.error)
```

## Environment Variables

```bash
SLACK_SIGNING_SECRET=your-signing-secret
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_APP_TOKEN=xapp-your-app-token
SLACK_ADMIN_USER_ID=U12345678
```

## Troubleshooting

### "appToken is required when socketMode is true"

Enable Socket Mode in your Slack app settings and generate an app-level token.

### Bot not responding in channels

Ensure the bot is invited to the channel: `/invite @your-bot-name`

### Rate limit errors

Increase `rateLimitPerMinute` or implement message queuing for high-traffic scenarios.
