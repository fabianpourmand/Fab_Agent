# Email Channel

The Email Channel enables agent communication via email using IMAP for incoming messages and SMTP for outgoing replies.

## Overview

- **IMAP Polling**: Monitors inbox for new messages
- **SMTP Replies**: Sends responses via nodemailer
- **Thread Tracking**: Maintains conversation threads via Message-ID
- **Sender Whitelist**: Optional access control by email address
- **Duplicate Prevention**: UID tracking prevents reprocessing

## Configuration

```typescript
import { EmailChannel, registerChannel } from 'fab_agent'

const emailChannel = new EmailChannel()

await emailChannel.initialize({
  type: 'email',
  enabled: true,
  credentials: {
    // IMAP (incoming)
    imapHost: 'imap.gmail.com',
    imapUser: 'agent@example.com',
    imapPassword: 'app-password-here',

    // SMTP (outgoing)
    smtpHost: 'smtp.gmail.com',
    smtpUser: 'agent@example.com',
    smtpPassword: 'app-password-here',
    fromAddress: 'agent@example.com',
  },
  options: {
    imapPort: 993,
    imapTls: true,
    imapMailbox: 'INBOX',
    pollIntervalMs: 30000,           // Check every 30 seconds

    smtpPort: 587,
    smtpSecure: false,               // Use STARTTLS
    fromName: 'Fab Agent',

    allowedSenders: [                // Optional whitelist
      'alice@example.com',
      'bob@example.com',
    ],
    subjectPrefix: '[Agent]',
    maxEmailSize: 1048576,           // 1MB max
  },
})

await emailChannel.start()
```

### Configuration Options

#### IMAP Settings (Incoming)

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `imapHost` | `string` | - | **Required.** IMAP server hostname |
| `imapPort` | `number` | `993` | IMAP server port |
| `imapUser` | `string` | - | **Required.** IMAP username |
| `imapPassword` | `string` | - | **Required.** IMAP password |
| `imapTls` | `boolean` | `true` | Use TLS for IMAP |
| `imapMailbox` | `string` | `'INBOX'` | Mailbox to monitor |
| `pollIntervalMs` | `number` | `30000` | Poll interval in ms |

#### SMTP Settings (Outgoing)

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `smtpHost` | `string` | - | **Required.** SMTP server hostname |
| `smtpPort` | `number` | `587` | SMTP server port |
| `smtpUser` | `string` | - | **Required.** SMTP username |
| `smtpPassword` | `string` | - | **Required.** SMTP password |
| `smtpSecure` | `boolean` | `false` | Use implicit TLS (port 465) |
| `fromAddress` | `string` | - | **Required.** Sender email address |
| `fromName` | `string` | - | Sender display name |

#### Security Settings

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `allowedSenders` | `string[]` | - | Whitelist of allowed senders |
| `subjectPrefix` | `string` | `'[Agent]'` | Prefix for reply subjects |
| `maxEmailSize` | `number` | `1048576` | Max email size in bytes (1MB) |

## Email Provider Setup

### Gmail

1. Enable 2-factor authentication
2. Generate an App Password:
   - Go to Google Account > Security > App passwords
   - Create password for "Mail"

```typescript
credentials: {
  imapHost: 'imap.gmail.com',
  imapUser: 'your-email@gmail.com',
  imapPassword: 'your-app-password',

  smtpHost: 'smtp.gmail.com',
  smtpUser: 'your-email@gmail.com',
  smtpPassword: 'your-app-password',
  fromAddress: 'your-email@gmail.com',
},
options: {
  imapPort: 993,
  imapTls: true,
  smtpPort: 587,
  smtpSecure: false,
}
```

### Microsoft 365 / Outlook

```typescript
credentials: {
  imapHost: 'outlook.office365.com',
  imapUser: 'your-email@outlook.com',
  imapPassword: 'your-password',

  smtpHost: 'smtp.office365.com',
  smtpUser: 'your-email@outlook.com',
  smtpPassword: 'your-password',
  fromAddress: 'your-email@outlook.com',
},
options: {
  imapPort: 993,
  imapTls: true,
  smtpPort: 587,
  smtpSecure: false,
}
```

### Custom Mail Server

```typescript
credentials: {
  imapHost: 'mail.example.com',
  imapUser: 'agent@example.com',
  imapPassword: 'password',

  smtpHost: 'mail.example.com',
  smtpUser: 'agent@example.com',
  smtpPassword: 'password',
  fromAddress: 'agent@example.com',
},
options: {
  imapPort: 993,
  smtpPort: 465,
  smtpSecure: true,  // Implicit TLS for port 465
}
```

## Message Handling

### Incoming Emails

```typescript
emailChannel.onMessage(async (message) => {
  console.log({
    id: message.id,
    channelId: message.channelId,     // Your email address
    userId: message.userId,            // Sender's email
    userName: message.userName,        // Sender's display name
    content: message.content,          // Email body (text)
    threadId: message.threadId,        // Message-ID header
    replyTo: message.replyTo,          // In-Reply-To header
    metadata: {
      subject: message.metadata?.subject,
      uid: message.metadata?.uid,
      messageId: message.metadata?.messageId,
      inReplyTo: message.metadata?.inReplyTo,
    },
  })
})
```

### Sending Replies

```typescript
await emailChannel.send({
  channelId: 'agent@example.com',     // From address
  userId: 'user@example.com',          // To address (recipient)
  content: 'Thank you for your email! Here is my response...',
  replyTo: originalMessageId,          // For threading
  metadata: {
    subject: 'Re: Original Subject',
  },
})
```

The channel automatically:
- Adds the configured subject prefix
- Avoids double "Re:" prefixes
- Sets `In-Reply-To` and `References` headers for threading

## Sender Whitelist

Restrict which senders can communicate with the agent:

```typescript
options: {
  allowedSenders: [
    'trusted@example.com',
    'team@company.com',
  ],
}
```

Emails from non-whitelisted senders are logged and discarded:
```
Email from non-whitelisted sender rejected: unknown@spam.com
```

## Thread Tracking

The channel maintains email threads using standard headers:

```typescript
// Original email
message.threadId = '<unique-message-id@example.com>'

// When replying, set replyTo to maintain thread
await emailChannel.send({
  // ...
  replyTo: message.threadId,
})
```

## Rate Limiting

Built-in rate limiting per sender:

- **Limit**: 10 messages per minute
- **Window**: 60 seconds (sliding window)

Rate-limited emails are logged and discarded.

## Duplicate Prevention

The channel tracks IMAP UIDs to prevent reprocessing:

```typescript
// Internal tracking
lastProcessedUid: number

// Only fetches messages with UID > lastProcessedUid
imap.search(['UNSEEN', ['UID', `${lastProcessedUid + 1}:*`]])
```

## Email Size Limits

```typescript
options: {
  maxEmailSize: 1048576,  // 1MB default
}
```

Emails exceeding the limit are logged and skipped:
```
Email exceeds maximum size limit, skipping (estimatedSize: 2MB, maxSize: 1MB)
```

## Complete Example

```typescript
import { EmailChannel, setupContainer } from 'fab_agent'

async function main() {
  await setupContainer()

  const email = new EmailChannel()

  await email.initialize({
    type: 'email',
    enabled: true,
    credentials: {
      imapHost: process.env.IMAP_HOST!,
      imapUser: process.env.EMAIL_USER!,
      imapPassword: process.env.EMAIL_PASSWORD!,
      smtpHost: process.env.SMTP_HOST!,
      smtpUser: process.env.EMAIL_USER!,
      smtpPassword: process.env.EMAIL_PASSWORD!,
      fromAddress: process.env.EMAIL_USER!,
    },
    options: {
      fromName: 'Fab Agent',
      pollIntervalMs: 30000,
      allowedSenders: process.env.ALLOWED_SENDERS?.split(','),
    },
  })

  email.onMessage(async (message) => {
    console.log(`Email from ${message.userName}: ${message.metadata?.subject}`)
    console.log(`Content: ${message.content.slice(0, 100)}...`)

    // Process with agent
    const response = await yourAgentProcess(message.content)

    // Send reply
    await email.send({
      channelId: message.channelId,
      userId: message.userId,
      content: response,
      replyTo: message.threadId,
      metadata: {
        subject: message.metadata?.subject,
      },
    })
  })

  await email.start()
  console.log('Email channel is running!')
}

main().catch(console.error)
```

## Environment Variables

```bash
IMAP_HOST=imap.gmail.com
SMTP_HOST=smtp.gmail.com
EMAIL_USER=agent@example.com
EMAIL_PASSWORD=your-app-password
ALLOWED_SENDERS=alice@example.com,bob@example.com
```

## Troubleshooting

### IMAP Connection Errors

- Verify IMAP is enabled in your email provider
- Check firewall rules for port 993
- Confirm TLS/SSL settings match your provider

### "Less secure apps" Warning (Gmail)

Use App Passwords instead of your regular password when using Gmail with 2FA enabled.

### Emails Not Being Processed

- Check `pollIntervalMs` - default is 30 seconds
- Verify emails are marked as UNSEEN in the mailbox
- Check `allowedSenders` whitelist if configured
