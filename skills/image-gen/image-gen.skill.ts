import OpenAI from 'openai'
import { promises as fs } from 'fs'
import path from 'path'

// ============================================================================
// Client factory
// ============================================================================

function getClient(): OpenAI {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new Error('OPENAI_API_KEY environment variable is required for image generation')
  return new OpenAI({ apiKey: key })
}

// ============================================================================
// Exported action handlers
// ============================================================================

export async function generate_image(params: {
  prompt: string
  size?: string
  quality?: string
  style?: string
  savePath?: string
  model?: string
}): Promise<{
  url: string
  revisedPrompt: string | undefined
  savedTo: string | null
  model: string
  size: string
}> {
  const client = getClient()
  const model = params.model ?? 'dall-e-3'

  const response = await client.images.generate({
    model,
    prompt: params.prompt,
    n: 1,
    size: (params.size ?? '1024x1024') as Parameters<typeof client.images.generate>[0]['size'],
    quality: (params.quality ?? 'standard') as Parameters<typeof client.images.generate>[0]['quality'],
    style: (params.style ?? 'vivid') as Parameters<typeof client.images.generate>[0]['style'],
    response_format: 'url',
  })

  const imageUrl = response.data[0].url!
  const revisedPrompt = response.data[0].revised_prompt

  if (params.savePath) {
    const imageResponse = await fetch(imageUrl)
    const buffer = Buffer.from(await imageResponse.arrayBuffer())
    await fs.mkdir(path.dirname(params.savePath), { recursive: true })
    await fs.writeFile(params.savePath, buffer)
  }

  return {
    url: imageUrl,
    revisedPrompt,
    savedTo: params.savePath ?? null,
    model,
    size: params.size ?? '1024x1024',
  }
}

export async function generate_variations(params: {
  imagePath: string
  count?: number
  size?: string
}): Promise<{
  variations: Array<{ url: string | undefined }>
  count: number
}> {
  const client = getClient()
  const imageBuffer = await fs.readFile(params.imagePath)

  const file = new File([imageBuffer], path.basename(params.imagePath), { type: 'image/png' })

  const response = await client.images.createVariation({
    image: file as Parameters<typeof client.images.createVariation>[0]['image'],
    n: Math.min(params.count ?? 1, 4),
    size: (params.size ?? '1024x1024') as Parameters<typeof client.images.createVariation>[0]['size'],
    response_format: 'url',
  })

  return {
    variations: response.data.map((img) => ({ url: img.url })),
    count: response.data.length,
  }
}

export async function describe_image(params: {
  imagePath: string
  question?: string
}): Promise<{ description: string; model: string }> {
  const anthropicKey = process.env.ANTHROPIC_API_KEY
  const openaiKey = process.env.OPENAI_API_KEY

  const imageBuffer = await fs.readFile(params.imagePath)
  const base64 = imageBuffer.toString('base64')
  const ext = path.extname(params.imagePath).slice(1) || 'png'
  const mediaType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`

  const question = params.question ?? 'Describe this image in detail.'

  if (anthropicKey) {
    const Anthropic = (await import('@anthropic-ai/sdk')).default
    const client = new Anthropic({ apiKey: anthropicKey })
    const response = await client.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: mediaType as 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp',
                data: base64,
              },
            },
            { type: 'text', text: question },
          ],
        },
      ],
    })
    const text = response.content[0].type === 'text' ? response.content[0].text : ''
    return { description: text, model: 'claude-haiku-4-5' }
  }

  if (openaiKey) {
    const client = new OpenAI({ apiKey: openaiKey })
    const response = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: { url: `data:${mediaType};base64,${base64}` },
            },
            { type: 'text', text: question },
          ],
        },
      ],
      max_tokens: 1024,
    })
    return {
      description: response.choices[0].message.content ?? '',
      model: 'gpt-4o-mini',
    }
  }

  throw new Error('Either ANTHROPIC_API_KEY or OPENAI_API_KEY is required for image description')
}
