/**
 * Voice Channel Implementation
 *
 * Implements the IChannel interface for voice-based communication using:
 *   - Porcupine (Picovoice) for wake word detection
 *   - OpenAI Whisper for speech-to-text transcription
 *   - ElevenLabs for text-to-speech synthesis
 *
 * All hardware-dependent subsystems (microphone, Porcupine, speakers) are
 * loaded lazily with graceful fallbacks so the channel can be constructed
 * and tested even when audio hardware is not available.
 *
 * Pipeline:
 *   Wake word → Audio recording → Whisper STT → InboundMessage dispatch
 *   → send() called → ElevenLabs TTS → audio playback
 *
 * @module channels/voice/voice.channel
 */

import 'reflect-metadata'
import { injectable } from 'tsyringe'
import { randomUUID } from 'crypto'
import { spawn } from 'child_process'
import { tmpdir } from 'os'
import { join } from 'path'
import { writeFile } from 'fs/promises'
import { z } from 'zod'
import OpenAI from 'openai'
import { toFile } from 'openai'

import {
  type IChannel,
  type ChannelConfig,
  type InboundMessage,
  type OutboundMessage,
  type MessageHandler,
  ChannelType,
} from '../../core/interfaces/index.js'
import { createChannelLogger, type Logger } from '../../observability/logger.js'
import {
  type VoiceChannelOptions,
  type VoiceState,
  VoiceChannelOptionsSchema,
} from './types.js'

// =============================================================================
// Constants
// =============================================================================

const CHANNEL_NAME = 'voice'

// =============================================================================
// VoiceChannel Implementation
// =============================================================================

/**
 * Voice channel that implements IChannel for microphone/speaker communication.
 *
 * Graceful degradation:
 * - If Porcupine is not available, wake word detection is disabled and the
 *   channel operates in manual mode (processAudio() must be called directly).
 * - If ElevenLabs fails, send() logs an error but does not throw.
 * - If audio playback is unavailable, the TTS audio file path is logged.
 */
@injectable()
export class VoiceChannel implements IChannel {
  readonly name = CHANNEL_NAME
  readonly type = ChannelType.VOICE

  private _isActive = false
  private _voiceState: VoiceState = 'idle'
  private options: VoiceChannelOptions | null = null
  private readonly messageHandlers: Set<MessageHandler> = new Set()
  private readonly logger: Logger

  // Lazily-loaded external clients
  private openaiClient: OpenAI | null = null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private elevenlabsClient: any = null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private porcupineHandle: any = null

  // Recording state
  private audioChunks: Buffer[] = []
  private silenceTimer: ReturnType<typeof setTimeout> | null = null
  private maxRecordingTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    this.logger = createChannelLogger(CHANNEL_NAME)
  }

  // ===========================================================================
  // IChannel: isActive
  // ===========================================================================

  get isActive(): boolean {
    return this._isActive
  }

  // ===========================================================================
  // Public: current voice state
  // ===========================================================================

  get voiceState(): VoiceState {
    return this._voiceState
  }

  // ===========================================================================
  // IChannel: initialize
  // ===========================================================================

  async initialize(config: ChannelConfig): Promise<void> {
    this.logger.info(
      { config: { type: config.type, enabled: config.enabled } },
      'Initializing Voice channel',
    )

    const rawOptions: Record<string, unknown> = {
      ...(config.credentials ?? {}),
      ...(config.options ?? {}),
    }

    // Map credential keys to option keys if provided via credentials block
    if (config.credentials?.porcupineAccessKey) {
      rawOptions['porcupineAccessKey'] = config.credentials.porcupineAccessKey
    }
    if (config.credentials?.openaiApiKey) {
      rawOptions['openaiApiKey'] = config.credentials.openaiApiKey
    }
    if (config.credentials?.elevenlabsApiKey) {
      rawOptions['elevenlabsApiKey'] = config.credentials.elevenlabsApiKey
    }

    try {
      this.options = VoiceChannelOptionsSchema.parse(rawOptions)
    } catch (error) {
      if (error instanceof z.ZodError) {
        throw new Error(`Invalid Voice channel options: ${error.message}`)
      }
      throw error
    }

    // Initialize OpenAI client for Whisper STT
    this.openaiClient = new OpenAI({ apiKey: this.options.openaiApiKey })

    // Initialize ElevenLabs client for TTS (graceful fallback)
    await this.initializeElevenLabs(this.options.elevenlabsApiKey)

    this.logger.info('Voice channel initialized successfully')
  }

  // ===========================================================================
  // IChannel: start
  // ===========================================================================

  async start(): Promise<void> {
    if (!this.options) {
      throw new Error('Voice channel must be initialized before starting')
    }

    this.logger.info('Starting Voice channel')
    this._isActive = true
    this.transitionState('idle')

    // Attempt to start Porcupine wake word detection
    await this.startWakeWordDetection()

    this.logger.info(
      { wakeWord: this.options.wakeWord, porcupineActive: this.porcupineHandle !== null },
      'Voice channel started',
    )
  }

  // ===========================================================================
  // IChannel: stop
  // ===========================================================================

  async stop(): Promise<void> {
    this.logger.info('Stopping Voice channel')

    this._isActive = false
    this.transitionState('idle')
    this.clearTimers()
    this.audioChunks = []

    // Shut down Porcupine if running
    if (this.porcupineHandle) {
      try {
        this.porcupineHandle.release()
      } catch (error) {
        this.logger.warn({ err: error }, 'Error releasing Porcupine handle')
      }
      this.porcupineHandle = null
    }

    this.logger.info('Voice channel stopped')
  }

  // ===========================================================================
  // IChannel: send
  // ===========================================================================

  /**
   * Converts the outbound message text to speech via ElevenLabs and plays it.
   *
   * If playback is disabled or ElevenLabs is unavailable the method logs
   * the generated file path and returns without error.
   */
  async send(message: OutboundMessage): Promise<void> {
    if (!this.options) {
      throw new Error('Voice channel is not initialized')
    }

    if (!message.content.trim()) {
      this.logger.debug('Skipping TTS for empty message content')
      return
    }

    this.logger.info({ contentLength: message.content.length }, 'Generating TTS audio')
    this.transitionState('speaking')

    try {
      const audioBuffer = await this.generateSpeech(message.content)

      if (audioBuffer) {
        const audioPath = join(tmpdir(), `voice-response-${randomUUID()}.mp3`)
        await writeFile(audioPath, audioBuffer)

        this.logger.info({ audioPath }, 'TTS audio file written')

        if (this.options.playbackEnabled) {
          await this.playAudioFile(audioPath)
        }
      } else {
        this.logger.warn('TTS generation returned empty buffer — skipping playback')
      }
    } catch (error) {
      this.logger.error({ err: error }, 'Failed to generate or play TTS audio')
    } finally {
      this.transitionState('idle')
    }
  }

  // ===========================================================================
  // IChannel: onMessage / offMessage
  // ===========================================================================

  onMessage(handler: MessageHandler): void {
    this.messageHandlers.add(handler)
    this.logger.debug({ handlerCount: this.messageHandlers.size }, 'Message handler registered')
  }

  offMessage(handler: MessageHandler): void {
    this.messageHandlers.delete(handler)
    this.logger.debug({ handlerCount: this.messageHandlers.size }, 'Message handler removed')
  }

  // ===========================================================================
  // Public: processAudio
  // ===========================================================================

  /**
   * Accepts a raw PCM audio buffer for transcription.
   *
   * This is the primary integration point for external audio sources and tests.
   * Internally this is also called by the Porcupine recording pipeline once
   * the wake word is detected and the utterance is captured.
   *
   * @param audioBuffer - Raw audio data (WAV or PCM at the configured sample rate)
   */
  async processAudio(audioBuffer: Buffer): Promise<void> {
    if (!this._isActive || !this.options) {
      this.logger.warn('processAudio called on inactive channel — ignoring')
      return
    }

    this.transitionState('processing')
    this.logger.info({ bufferSize: audioBuffer.length }, 'Processing audio buffer')

    try {
      const transcript = await this.transcribeAudio(audioBuffer)

      if (!transcript.trim()) {
        this.logger.debug('Transcription returned empty text — discarding')
        this.transitionState('idle')
        return
      }

      this.logger.info({ transcript }, 'Transcription complete')

      const inboundMessage: InboundMessage = {
        id: randomUUID(),
        channelType: ChannelType.VOICE,
        channelId: CHANNEL_NAME,
        userId: this.options.userId,
        content: transcript,
        timestamp: new Date(),
        metadata: { voiceState: this._voiceState },
      }

      await this.dispatchMessage(inboundMessage)
    } catch (error) {
      this.logger.error({ err: error }, 'Error processing audio buffer')
      this.transitionState('idle')
    }
  }

  // ===========================================================================
  // Private: ElevenLabs initialization
  // ===========================================================================

  private async initializeElevenLabs(apiKey: string): Promise<void> {
    try {
      const { ElevenLabsClient } = await import('elevenlabs')
      this.elevenlabsClient = new ElevenLabsClient({ apiKey })
      this.logger.info('ElevenLabs client initialized')
    } catch (error) {
      this.logger.warn({ err: error }, 'ElevenLabs package not available — TTS disabled')
    }
  }

  // ===========================================================================
  // Private: Porcupine wake word detection
  // ===========================================================================

  private async startWakeWordDetection(): Promise<void> {
    if (!this.options) return

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let PorcupineModule: any
    try {
      PorcupineModule = await import('@picovoice/porcupine-node')
    } catch {
      this.logger.warn('Porcupine not available — wake word detection disabled')
      return
    }

    try {
      const { Porcupine, BuiltinKeyword } = PorcupineModule

      // Map the configured wake word string to a BuiltinKeyword enum value
      const keywordName = this.options.wakeWord.toUpperCase().replace(/-/g, '_')
      const keyword = BuiltinKeyword[keywordName as keyof typeof BuiltinKeyword] ?? BuiltinKeyword.PORCUPINE

      this.porcupineHandle = new Porcupine(
        this.options.porcupineAccessKey,
        [keyword],
        [this.options.wakeWordSensitivity],
      )

      this.logger.info(
        { wakeWord: this.options.wakeWord, sensitivity: this.options.wakeWordSensitivity },
        'Porcupine wake word engine initialized',
      )

      // Begin the continuous listen loop
      this.runWakeWordLoop()
    } catch (error) {
      this.logger.warn({ err: error }, 'Failed to initialize Porcupine engine — wake word detection disabled')
    }
  }

  /**
   * Continuous loop that feeds microphone frames into Porcupine.
   * This is intentionally lightweight — real microphone capture would be
   * wired in here via a native audio binding or node-record-lpcm16.
   */
  private runWakeWordLoop(): void {
    if (!this.porcupineHandle || !this._isActive) return

    this.logger.debug('Wake word detection loop started — awaiting wake word')

    // NOTE: In a full implementation, a native microphone stream would feed
    // Int16Array frames of porcupineHandle.frameLength samples into
    // porcupineHandle.process(frame). A return value of 0 means the wake
    // word was detected.
    //
    // Example:
    //   const keywordIndex = this.porcupineHandle.process(pcmFrame)
    //   if (keywordIndex === 0) this.onWakeWordDetected()
    //
    // Because native audio capture requires platform bindings that may not
    // be present in all environments, the actual microphone stream is not
    // started here. Call processAudio() directly to inject audio for testing
    // or when driving audio from an external source.
    this.logger.info('Wake word detection active — call processAudio() to inject audio frames')
  }

  /**
   * Called when the wake word is detected. Transitions to 'listening' state
   * and begins recording until silence or max duration is reached.
   */
  onWakeWordDetected(): void {
    if (!this.options || this._voiceState !== 'idle') return

    this.logger.info('Wake word detected — beginning audio recording')
    this.transitionState('listening')
    this.audioChunks = []

    // Set max recording safety guard
    this.maxRecordingTimer = setTimeout(() => {
      this.logger.info('Maximum recording duration reached — stopping recording')
      void this.finalizeRecording()
    }, this.options.maxRecordingMs)
  }

  /**
   * Called by the audio recording subsystem when a frame of audio arrives.
   * Resets the silence timer on each frame.
   */
  onAudioFrame(frame: Buffer): void {
    if (!this.options || this._voiceState !== 'listening') return

    this.audioChunks = [...this.audioChunks, frame]

    // Reset silence timer
    if (this.silenceTimer) clearTimeout(this.silenceTimer)
    this.silenceTimer = setTimeout(() => {
      this.logger.info('Silence timeout — stopping recording')
      void this.finalizeRecording()
    }, this.options.silenceTimeoutMs)
  }

  /**
   * Concatenates recorded audio chunks and passes them to processAudio().
   */
  private async finalizeRecording(): Promise<void> {
    this.clearTimers()

    if (this.audioChunks.length === 0) {
      this.logger.debug('No audio chunks recorded — returning to idle')
      this.transitionState('idle')
      return
    }

    const combined = Buffer.concat(this.audioChunks)
    this.audioChunks = []

    await this.processAudio(combined)
  }

  // ===========================================================================
  // Private: Whisper STT
  // ===========================================================================

  private async transcribeAudio(audioBuffer: Buffer): Promise<string> {
    if (!this.openaiClient || !this.options) {
      throw new Error('OpenAI client is not initialized')
    }

    // Wrap the buffer in a File-compatible object for the OpenAI SDK
    const audioFile = await toFile(audioBuffer, 'audio.wav', { type: 'audio/wav' })

    const transcriptionParams: OpenAI.Audio.TranscriptionCreateParamsNonStreaming = {
      file: audioFile,
      model: this.options.whisperModel,
    }

    if (this.options.language) {
      transcriptionParams.language = this.options.language
    }

    const response = await this.openaiClient.audio.transcriptions.create(transcriptionParams)
    return response.text
  }

  // ===========================================================================
  // Private: ElevenLabs TTS
  // ===========================================================================

  private async generateSpeech(text: string): Promise<Buffer | null> {
    if (!this.elevenlabsClient || !this.options) {
      this.logger.warn('ElevenLabs client not available — skipping TTS generation')
      return null
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const audioStream: any = await this.elevenlabsClient.generate({
        voice: this.options.elevenlabsVoiceId,
        text,
        model_id: this.options.elevenlabsModel,
      })

      // Collect stream chunks into a single Buffer
      const chunks: Buffer[] = []
      for await (const chunk of audioStream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }

      return Buffer.concat(chunks)
    } catch (error) {
      this.logger.error({ err: error }, 'ElevenLabs TTS generation failed')
      return null
    }
  }

  // ===========================================================================
  // Private: Audio playback
  // ===========================================================================

  /**
   * Plays an audio file using a platform-appropriate command-line player.
   *
   * - macOS: `afplay`
   * - Linux: `aplay`
   * - Other: logs the file path for external consumption
   */
  private playAudioFile(audioPath: string): Promise<void> {
    return new Promise((resolve) => {
      const platform = process.platform

      let command: string
      let args: string[]

      if (platform === 'darwin') {
        command = 'afplay'
        args = [audioPath]
      } else if (platform === 'linux') {
        command = 'aplay'
        args = [audioPath]
      } else {
        this.logger.info({ audioPath }, 'Audio playback not supported on this platform — file path logged')
        resolve()
        return
      }

      this.logger.debug({ command, audioPath }, 'Starting audio playback')

      const player = spawn(command, args, { stdio: 'ignore' })

      player.on('close', (code) => {
        if (code !== 0) {
          this.logger.warn({ code, command }, 'Audio playback process exited with non-zero code')
        } else {
          this.logger.debug('Audio playback complete')
        }
        resolve()
      })

      player.on('error', (err) => {
        this.logger.warn({ err, command }, 'Audio playback process error — playback unavailable')
        resolve()
      })
    })
  }

  // ===========================================================================
  // Private: dispatch inbound message to handlers
  // ===========================================================================

  private async dispatchMessage(message: InboundMessage): Promise<void> {
    if (this.messageHandlers.size === 0) {
      this.logger.warn('No message handlers registered — inbound message dropped')
      this.transitionState('idle')
      return
    }

    const handlerPromises = Array.from(this.messageHandlers).map(async (handler) => {
      try {
        await handler(message)
      } catch (error) {
        this.logger.error({ err: error }, 'Message handler threw an unhandled error')
      }
    })

    await Promise.all(handlerPromises)
    this.transitionState('idle')
  }

  // ===========================================================================
  // Private: state machine helpers
  // ===========================================================================

  private transitionState(next: VoiceState): void {
    const previous = this._voiceState
    this._voiceState = next
    this.logger.debug({ previous, next }, 'Voice state transition')
  }

  private clearTimers(): void {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer)
      this.silenceTimer = null
    }
    if (this.maxRecordingTimer) {
      clearTimeout(this.maxRecordingTimer)
      this.maxRecordingTimer = null
    }
  }
}
