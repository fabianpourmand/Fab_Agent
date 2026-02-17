import { z } from 'zod'
import { chromium, type Browser, type Page } from 'playwright'
import { BaseTool } from '../base/base-tool.js'
import {
  ApprovalLevel,
  type ExecutionContext,
  type ToolSchema,
} from '../../core/interfaces/index.js'

// =============================================================================
// INPUT SCHEMA
// =============================================================================

const BrowserInputSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('goto'),
    url: z.string().url('url must be a valid URL'),
    timeout: z.number().int().positive().default(30000),
    headless: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('screenshot'),
    screenshotPath: z.string().optional(),
    timeout: z.number().int().positive().default(30000),
    headless: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('extract_text'),
    selector: z.string().optional(),
    timeout: z.number().int().positive().default(30000),
    headless: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('click'),
    selector: z.string().min(1, 'selector is required for click action'),
    timeout: z.number().int().positive().default(30000),
    headless: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('type'),
    selector: z.string().min(1, 'selector is required for type action'),
    text: z.string(),
    timeout: z.number().int().positive().default(30000),
    headless: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('evaluate'),
    script: z.string().min(1, 'script is required for evaluate action'),
    timeout: z.number().int().positive().default(30000),
    headless: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('wait_for'),
    selector: z.string().min(1, 'selector is required for wait_for action'),
    timeout: z.number().int().positive().default(30000),
    headless: z.boolean().default(true),
  }),
])

type BrowserInput = z.infer<typeof BrowserInputSchema>

// =============================================================================
// OUTPUT TYPES
// =============================================================================

interface GotoOutput {
  url: string
  title: string
}

interface ScreenshotOutput {
  path: string | undefined
  dataUrl: string
}

interface ExtractTextOutput {
  text: string
}

interface ClickOutput {
  clicked: string
}

interface TypeOutput {
  typed: string
}

interface EvaluateOutput {
  result: unknown
}

interface WaitForOutput {
  found: boolean
}

type BrowserOutput =
  | GotoOutput
  | ScreenshotOutput
  | ExtractTextOutput
  | ClickOutput
  | TypeOutput
  | EvaluateOutput
  | WaitForOutput

// =============================================================================
// BROWSER TOOL
// =============================================================================

/**
 * BrowserTool - Automate browser interactions using Playwright.
 *
 * Requires HIGH approval level. Supports navigation, screenshots,
 * text extraction, element interaction, script evaluation, and waiting.
 */
export class BrowserTool extends BaseTool {
  readonly name = 'browser'
  readonly description =
    'Automate browser interactions, take screenshots, and extract web content'
  readonly approvalLevel = ApprovalLevel.HIGH
  readonly tags = ['builtin', 'browser', 'web', 'automation']

  readonly schema: ToolSchema = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: 'The browser action to perform',
        enum: ['goto', 'screenshot', 'extract_text', 'click', 'type', 'evaluate', 'wait_for'],
      },
      url: {
        type: 'string',
        description: 'URL to navigate to (required for goto action)',
      },
      selector: {
        type: 'string',
        description: 'CSS selector for click, type, wait_for, or extract_text actions',
      },
      text: {
        type: 'string',
        description: 'Text to type into the element (required for type action)',
      },
      script: {
        type: 'string',
        description: 'JavaScript to evaluate in the page context (required for evaluate action)',
      },
      timeout: {
        type: 'number',
        description: 'Timeout in milliseconds (default: 30000)',
        default: 30000,
      },
      screenshotPath: {
        type: 'string',
        description: 'Optional file path to save the screenshot (for screenshot action)',
      },
      headless: {
        type: 'boolean',
        description: 'Run browser in headless mode (default: true)',
        default: true,
      },
    },
    required: ['action'],
    additionalProperties: false,
  }

  private browser: Browser | null = null

  constructor() {
    super()
    this.inputValidator = BrowserInputSchema
  }

  protected async executeInternal(
    params: Record<string, unknown>,
    _context: ExecutionContext
  ): Promise<BrowserOutput> {
    const input: BrowserInput = BrowserInputSchema.parse(params)

    if (!this.browser) {
      this.browser = await chromium.launch({ headless: input.headless ?? true })
    }

    const page: Page = await this.browser.newPage()
    page.setDefaultTimeout(input.timeout ?? 30000)

    try {
      switch (input.action) {
        case 'goto': {
          await page.goto(input.url, { waitUntil: 'domcontentloaded' })
          return {
            url: page.url(),
            title: await page.title(),
          }
        }

        case 'screenshot': {
          const buffer = await page.screenshot({
            path: input.screenshotPath,
            type: 'png',
          })
          const dataUrl = `data:image/png;base64,${buffer.toString('base64')}`
          return {
            path: input.screenshotPath,
            dataUrl,
          }
        }

        case 'extract_text': {
          let text: string
          if (input.selector) {
            text = await page.locator(input.selector).innerText()
          } else {
            text = await page.evaluate('document.body.innerText') as string
          }
          return { text }
        }

        case 'click': {
          await page.locator(input.selector).click()
          return { clicked: input.selector }
        }

        case 'type': {
          await page.locator(input.selector).fill(input.text)
          return { typed: input.text }
        }

        case 'evaluate': {
          const result = await page.evaluate(input.script)
          return { result }
        }

        case 'wait_for': {
          await page.waitForSelector(input.selector, { timeout: input.timeout ?? 30000 })
          return { found: true }
        }
      }
    } finally {
      await page.close()
    }
  }

  /**
   * Close the underlying browser instance and release resources.
   */
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close()
      this.browser = null
    }
  }

  /**
   * Check whether Playwright is available in the current environment.
   */
  async isAvailable(_context: ExecutionContext): Promise<boolean> {
    try {
      require.resolve('playwright')
      return true
    } catch {
      return false
    }
  }
}
