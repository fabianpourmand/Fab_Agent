/**
 * Voice Channel Types
 *
 * Defines all types, interfaces, and Zod schemas specific to the Voice channel.
 * Supports wake word detection (Porcupine), speech-to-text (Whisper),
 * and text-to-speech (ElevenLabs).
 *
 * @module channels/voice/types
 */

import { z } from 'zod'

// =============================================================================
// Voice Channel Options
// =============================================================================

/**
 * Zod schema for Voice channel configuration options
 */
export const VoiceChannelOptionsSchema = z.object({
  // Wake word detection (Porcupine)
  /** Picovoice access key for wake word detection */
  porcupineAccessKey: z.string(),
  /** Built-in keyword name for Porcupine (e.g. 'porcupine', 'alexa', 'hey google') */
  wakeWord: z.string().default('porcupine'),
  /** Wake word detection sensitivity — 0.0 (least sensitive) to 1.0 (most sensitive) */
  wakeWordSensitivity: z.number().min(0).max(1).default(0.5),

  // Speech-to-text (OpenAI Whisper)
  /** OpenAI API key for Whisper transcription */
  openaiApiKey: z.string(),
  /** Whisper model to use */
  whisperModel: z.string().default('whisper-1'),
  /** Optional ISO 639-1 language code (e.g. 'en', 'de') to improve accuracy */
  language: z.string().optional(),

  // Text-to-speech (ElevenLabs)
  /** ElevenLabs API key */
  elevenlabsApiKey: z.string(),
  /** ElevenLabs voice ID — defaults to Rachel */
  elevenlabsVoiceId: z.string().default('21m00Tcm4TlvDq8ikWAM'),
  /** ElevenLabs TTS model */
  elevenlabsModel: z.string().default('eleven_monolingual_v1'),

  // Audio settings
  /** Audio input device identifier (optional, uses default when omitted) */
  audioDevice: z.string().optional(),
  /** Audio sample rate in Hz */
  sampleRate: z.number().int().positive().default(16000),
  /** Milliseconds of silence before recording stops */
  silenceTimeoutMs: z.number().int().positive().default(2000),
  /** Maximum allowed recording duration in milliseconds */
  maxRecordingMs: z.number().int().positive().default(30000),

  // Behavior
  /** Logical user identifier attached to every inbound message */
  userId: z.string().default('voice-user'),
  /** Whether to auto-play TTS responses through the system audio output */
  playbackEnabled: z.boolean().default(true),
})

export type VoiceChannelOptions = z.infer<typeof VoiceChannelOptionsSchema>

// =============================================================================
// Voice State Machine
// =============================================================================

/**
 * The current operational state of the voice channel pipeline.
 *
 * Transitions:
 *   idle → listening  (wake word detected)
 *   listening → processing  (silence timeout or max duration reached)
 *   processing → speaking   (transcription ready, dispatching TTS)
 *   speaking → idle         (playback complete)
 */
export type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking'
