/**
 * Webhook Handler
 *
 * Provides a registry for webhook-triggered jobs.
 * External systems POST to a registered webhook URL (e.g. via WebChannel)
 * and the handler fires the associated job.
 *
 * Integration: Call `webhookHandler.handle(name, payload)` from your
 * web channel's route handler to trigger the job.
 */

import { getRootLogger } from '../observability/logger.js'

// =============================================================================
// TYPES
// =============================================================================

export type WebhookJobHandler = (name: string, payload: unknown) => Promise<void>

export interface WebhookRegistration {
  name: string
  secret?: string
  handler: WebhookJobHandler
  registeredAt: Date
  invokeCount: number
  lastInvokedAt?: Date
}

// =============================================================================
// WEBHOOK HANDLER
// =============================================================================

export class WebhookHandler {
  private readonly registrations = new Map<string, WebhookRegistration>()
  private readonly logger = getRootLogger().child({ component: 'WebhookHandler' })

  /**
   * Register a named webhook.
   * `name` becomes the path identifier (e.g. POST /webhooks/:name).
   * If `secret` is provided, callers must include it as the
   * `x-webhook-secret` header (validated by the channel layer).
   */
  register(name: string, handler: WebhookJobHandler, secret?: string): void {
    this.registrations.set(name, {
      name,
      secret,
      handler,
      registeredAt: new Date(),
      invokeCount: 0
    })
    this.logger.info({ webhook: name, hasSecret: !!secret }, 'Webhook registered')
  }

  /**
   * Unregister a webhook.
   */
  unregister(name: string): boolean {
    const deleted = this.registrations.delete(name)
    if (deleted) this.logger.info({ webhook: name }, 'Webhook unregistered')
    return deleted
  }

  /**
   * Invoke a registered webhook handler.
   * Pass `incomingSecret` if the registration requires it.
   * Throws if not found or secret mismatch.
   */
  async handle(name: string, payload: unknown, incomingSecret?: string): Promise<void> {
    const reg = this.registrations.get(name)
    if (!reg) {
      throw new Error(`Webhook '${name}' not registered`)
    }

    if (reg.secret && reg.secret !== incomingSecret) {
      this.logger.warn({ webhook: name }, 'Webhook secret mismatch')
      throw new Error(`Invalid webhook secret for '${name}'`)
    }

    reg.invokeCount++
    reg.lastInvokedAt = new Date()

    this.logger.info({ webhook: name, invokeCount: reg.invokeCount }, 'Webhook invoked')

    try {
      await reg.handler(name, payload)
    } catch (err) {
      this.logger.error({
        webhook: name,
        error: err instanceof Error ? err.message : String(err)
      }, 'Webhook handler error')
      throw err
    }
  }

  /**
   * Check if a webhook name is registered.
   */
  has(name: string): boolean {
    return this.registrations.has(name)
  }

  /**
   * List all registered webhook names.
   */
  listNames(): string[] {
    return Array.from(this.registrations.keys())
  }

  /**
   * Get registration info for a webhook.
   */
  getInfo(name: string): Omit<WebhookRegistration, 'handler' | 'secret'> | null {
    const reg = this.registrations.get(name)
    if (!reg) return null
    return {
      name: reg.name,
      registeredAt: reg.registeredAt,
      invokeCount: reg.invokeCount,
      lastInvokedAt: reg.lastInvokedAt
    }
  }
}

// Singleton instance
let _instance: WebhookHandler | null = null

export function getWebhookHandler(): WebhookHandler {
  if (!_instance) {
    _instance = new WebhookHandler()
  }
  return _instance
}
