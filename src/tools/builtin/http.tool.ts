import { z } from 'zod'
import { BaseTool } from '../base/base-tool.js'
import {
  ApprovalLevel,
  type ExecutionContext,
  type ToolSchema,
} from '../../core/interfaces/index.js'

// =============================================================================
// INPUT SCHEMA
// =============================================================================

const HttpInputSchema = z.object({
  method: z
    .enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'])
    .default('GET'),
  url: z.string().url(),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
  timeout: z.number().int().positive().max(60000).default(30000),
  responseType: z.enum(['json', 'text', 'blob', 'auto']).default('auto'),
})

type HttpInput = z.infer<typeof HttpInputSchema>

// =============================================================================
// OUTPUT TYPE
// =============================================================================

interface HttpOutput {
  status: number
  statusText: string
  headers: Record<string, string>
  body: unknown
}

// =============================================================================
// HTTP TOOL
// =============================================================================

/**
 * HttpTool - Make HTTP requests to external services.
 *
 * Uses native fetch with AbortSignal for timeout control.
 * Optionally restricts requests to an allowed-domains list.
 */
export class HttpTool extends BaseTool {
  readonly name = 'http'
  readonly description = 'Make HTTP requests to external services'
  readonly approvalLevel = ApprovalLevel.MEDIUM
  readonly tags = ['builtin', 'network', 'http']

  readonly schema: ToolSchema = {
    type: 'object',
    properties: {
      method: {
        type: 'string',
        description: 'HTTP method (default: GET)',
        enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'],
        default: 'GET',
      },
      url: {
        type: 'string',
        description: 'Target URL (must be a valid URL)',
      },
      headers: {
        type: 'object',
        description: 'Optional request headers as key-value pairs',
      },
      body: {
        type: 'object',
        description: 'Optional request body',
      },
      timeout: {
        type: 'number',
        description: 'Request timeout in milliseconds (default: 30000, max: 60000)',
        default: 30000,
      },
      responseType: {
        type: 'string',
        description: 'Expected response type: json, text, blob, or auto (default: auto)',
        enum: ['json', 'text', 'blob', 'auto'],
        default: 'auto',
      },
    },
    required: ['url'],
    additionalProperties: false,
  }

  private readonly allowedDomains: Set<string>

  constructor(allowedDomains: string[] = []) {
    super()
    this.allowedDomains = new Set(allowedDomains)
    this.inputValidator = HttpInputSchema
  }

  protected async executeInternal(
    params: Record<string, unknown>,
    _context: ExecutionContext
  ): Promise<HttpOutput> {
    const input: HttpInput = HttpInputSchema.parse(params)
    const { method, url, headers, body, timeout, responseType } = input

    if (this.allowedDomains.size > 0) {
      const hostname = new URL(url).hostname
      if (!this.allowedDomains.has(hostname)) {
        throw new Error(
          `Domain '${hostname}' is not in the allowed domains list`
        )
      }
    }

    const requestHeaders: Record<string, string> = { ...headers }

    const requestInit: RequestInit = {
      method,
      headers: requestHeaders,
      signal: AbortSignal.timeout(timeout),
    }

    if (body !== undefined && body !== null) {
      if (typeof body === 'object') {
        requestInit.body = JSON.stringify(body)
        if (!requestHeaders['Content-Type'] && !requestHeaders['content-type']) {
          requestHeaders['Content-Type'] = 'application/json'
        }
      } else {
        requestInit.body = String(body)
      }
    }

    let response: Response
    try {
      response = await fetch(url, requestInit)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`HTTP request failed for '${url}': ${message}`)
    }

    const responseHeaders: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value
    })

    const contentType = response.headers.get('content-type') ?? ''

    let responseBody: unknown
    const effectiveResponseType =
      responseType === 'auto'
        ? contentType.includes('application/json')
          ? 'json'
          : 'text'
        : responseType

    try {
      if (effectiveResponseType === 'json') {
        responseBody = await response.json()
      } else if (effectiveResponseType === 'blob') {
        responseBody = await response.blob()
      } else {
        responseBody = await response.text()
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Failed to parse response body from '${url}': ${message}`)
    }

    return {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
      body: responseBody,
    }
  }
}
