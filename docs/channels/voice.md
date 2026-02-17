# Voice Channel

The Voice Channel enables voice-based interaction with the agent using wake word detection, speech-to-text, and text-to-speech.

## Overview

- **Wake Word**: Porcupine (Picovoice) for hands-free activation
- **Speech-to-Text**: OpenAI Whisper for transcription
- **Text-to-Speech**: ElevenLabs for natural voice synthesis
- **Graceful Degradation**: Works even without audio hardware

## Pipeline

```
Wake Word Detection → Audio Recording → Whisper STT → Message Dispatch
                                                            ↓
Audio Playback ← ElevenLabs TTS ← Agent Response ← Handler
```

## Configuration

```typescript
import { VoiceChannel, registerChannel } from 'fab_agent'

const voiceChannel = new VoiceChannel()

await voiceChannel.initialize({
  type: 'voice',
  enabled: true,
  credentials: {
    porcupineAccessKey: 'YOUR_PICOVOICE_ACCESS_KEY',
    openaiApiKey: 'YOUR_OPENAI_API_KEY',
    elevenlabsApiKey: 'YOUR_ELEVENLABS_API_KEY',
  },
  options: {
    // Wake word
    wakeWord: 'porcupine',           // Built-in keyword
    wakeWordSensitivity: 0.5,        // 0.0 to 1.0

    // Speech-to-text
    whisperModel: 'whisper-1',
    language: 'en',                   // ISO 639-1 code

    // Text-to-speech
    elevenlabsVoiceId: '21m00Tcm4TlvDq8ikWAM',  // Rachel
    elevenlabsModel: 'eleven_monolingual_v1',

    // Audio settings
    sampleRate: 16000,
    silenceTimeoutMs: 2000,          // Stop after 2s silence
    maxRecordingMs: 30000,           // Max 30s recording

    // Behavior
    userId: 'voice-user',
    playbackEnabled: true,
  },
})

await voiceChannel.start()
```

### Configuration Options

#### Wake Word (Porcupine)

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `porcupineAccessKey` | `string` | - | **Required.** Picovoice access key |
| `wakeWord` | `string` | `'porcupine'` | Built-in keyword name |
| `wakeWordSensitivity` | `number` | `0.5` | Detection sensitivity (0.0-1.0) |

**Available built-in wake words:**
- `porcupine`
- `alexa`
- `americano`
- `blueberry`
- `bumblebee`
- `computer`
- `grapefruit`
- `grasshopper`
- `hey google`
- `hey siri`
- `jarvis`
- `ok google`
- `picovoice`
- `terminator`

#### Speech-to-Text (Whisper)

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `openaiApiKey` | `string` | - | **Required.** OpenAI API key |
| `whisperModel` | `string` | `'whisper-1'` | Whisper model version |
| `language` | `string` | - | ISO 639-1 language code |

#### Text-to-Speech (ElevenLabs)

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `elevenlabsApiKey` | `string` | - | **Required.** ElevenLabs API key |
| `elevenlabsVoiceId` | `string` | `'21m00Tcm4TlvDq8ikWAM'` | Voice ID (Rachel) |
| `elevenlabsModel` | `string` | `'eleven_monolingual_v1'` | TTS model |

#### Audio Settings

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `audioDevice` | `string` | - | Audio input device (uses default) |
| `sampleRate` | `number` | `16000` | Audio sample rate in Hz |
| `silenceTimeoutMs` | `number` | `2000` | Stop recording after silence |
| `maxRecordingMs` | `number` | `30000` | Maximum recording duration |

#### Behavior

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `userId` | `string` | `'voice-user'` | User ID for messages |
| `playbackEnabled` | `boolean` | `true` | Auto-play TTS responses |

## State Machine

The voice channel operates as a state machine:

```
┌─────────┐  wake word  ┌───────────┐  silence/max  ┌────────────┐
│  idle   │ ──────────> │ listening │ ────────────> │ processing │
└─────────┘             └───────────┘               └────────────┘
     ^                                                     │
     │                                                     │
     │        ┌──────────┐  playback done                  │
     └─────── │ speaking │ <───────────────────────────────┘
              └──────────┘
```

**States:**
- `idle`: Waiting for wake word
- `listening`: Recording audio after wake word
- `processing`: Transcribing and processing message
- `speaking`: Playing TTS response

## API Usage

### Get Current State

```typescript
const state = voiceChannel.voiceState  // 'idle' | 'listening' | 'processing' | 'speaking'
```

### Process Audio Directly

For testing or external audio sources:

```typescript
// Process a WAV buffer directly
const audioBuffer = fs.readFileSync('recording.wav')
await voiceChannel.processAudio(audioBuffer)
```

### Message Handling

```typescript
voiceChannel.onMessage(async (message) => {
  console.log({
    id: message.id,
    channelId: message.channelId,     // 'voice'
    userId: message.userId,            // Configured userId
    content: message.content,          // Transcribed text
    metadata: {
      voiceState: message.metadata?.voiceState,
    },
  })

  // Process and respond
  const response = await yourAgentProcess(message.content)

  // This triggers TTS and playback
  await voiceChannel.send({
    channelId: message.channelId,
    userId: message.userId,
    content: response,
  })
})
```

### Manual Wake Word Detection

For custom audio pipelines:

```typescript
// Simulate wake word detection
voiceChannel.onWakeWordDetected()

// Feed audio frames during listening state
const audioFrame = Buffer.from([/* PCM data */])
voiceChannel.onAudioFrame(audioFrame)

// Recording auto-stops on silence or max duration
```

## Graceful Degradation

The channel handles missing dependencies gracefully:

### No Porcupine

```typescript
// Log: "Porcupine not available - wake word detection disabled"
// Channel operates in manual mode - use processAudio() directly
```

### No ElevenLabs

```typescript
// Log: "ElevenLabs package not available - TTS disabled"
// Responses are logged but not spoken
```

### No Audio Playback

```typescript
// On unsupported platforms:
// Log: "Audio playback not supported on this platform - file path logged"
// audioPath: /tmp/voice-response-uuid.mp3
```

## Platform Support

### Audio Playback

| Platform | Command | Notes |
|----------|---------|-------|
| macOS | `afplay` | Built-in |
| Linux | `aplay` | Install ALSA utils |
| Windows | - | File path logged for external player |

### Porcupine

Requires platform-specific binaries. Install via:
```bash
npm install @picovoice/porcupine-node
```

## Complete Example

```typescript
import { VoiceChannel, setupContainer } from 'fab_agent'

async function main() {
  await setupContainer()

  const voice = new VoiceChannel()

  await voice.initialize({
    type: 'voice',
    enabled: true,
    credentials: {
      porcupineAccessKey: process.env.PORCUPINE_ACCESS_KEY!,
      openaiApiKey: process.env.OPENAI_API_KEY!,
      elevenlabsApiKey: process.env.ELEVENLABS_API_KEY!,
    },
    options: {
      wakeWord: 'jarvis',
      wakeWordSensitivity: 0.6,
      language: 'en',
      silenceTimeoutMs: 2500,
      playbackEnabled: true,
    },
  })

  voice.onMessage(async (message) => {
    console.log(`Voice input: "${message.content}"`)

    // Process with agent
    const response = await yourAgentProcess(message.content)
    console.log(`Agent response: "${response}"`)

    // Speak the response
    await voice.send({
      channelId: message.channelId,
      userId: message.userId,
      content: response,
    })
  })

  await voice.start()
  console.log('Voice channel started! Say the wake word to begin.')
}

main().catch(console.error)
```

## Testing Without Hardware

```typescript
// Test STT pipeline
const testAudio = fs.readFileSync('test-recording.wav')
await voiceChannel.processAudio(testAudio)

// Test TTS pipeline
await voiceChannel.send({
  channelId: 'voice',
  userId: 'test-user',
  content: 'Hello, this is a test of the voice synthesis.',
})
// Check /tmp for generated audio file
```

## Environment Variables

```bash
PORCUPINE_ACCESS_KEY=your-picovoice-key
OPENAI_API_KEY=sk-your-openai-key
ELEVENLABS_API_KEY=your-elevenlabs-key
```

## Getting API Keys

### Picovoice (Porcupine)

1. Sign up at [picovoice.ai](https://picovoice.ai/)
2. Get your access key from the console

### OpenAI (Whisper)

1. Sign up at [platform.openai.com](https://platform.openai.com/)
2. Create an API key

### ElevenLabs

1. Sign up at [elevenlabs.io](https://elevenlabs.io/)
2. Get your API key from profile settings
3. Find voice IDs in the Voice Library

## Troubleshooting

### "Porcupine not available"

Install the Porcupine package:
```bash
npm install @picovoice/porcupine-node
```

### Empty Transcriptions

- Ensure audio is in WAV/PCM format at the configured sample rate
- Check that the recording contains audible speech
- Verify OpenAI API key is valid

### TTS Not Playing

- Check `playbackEnabled` is `true`
- Verify ElevenLabs API key is valid
- On Linux, ensure `aplay` is installed
- Check `/tmp` for generated audio files
