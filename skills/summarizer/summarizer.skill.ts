import Anthropic from '@anthropic-ai/sdk'

// =============================================================================
// CLIENT
// =============================================================================

function getClient(): Anthropic | null {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return null
  return new Anthropic({ apiKey: key })
}

async function callLLM(prompt: string): Promise<string> {
  const client = getClient()
  if (!client) {
    return extractiveSummary(prompt)
  }
  const response = await client.messages.create({
    model: 'claude-haiku-4-5-20251101',
    max_tokens: 1024,
    messages: [{ role: 'user', content: prompt }],
  })
  return response.content[0].type === 'text' ? response.content[0].text : ''
}

function extractiveSummary(text: string, maxSentences = 3): string {
  const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [text]
  return sentences.slice(0, maxSentences).join(' ').trim()
}

// =============================================================================
// ACTIONS
// =============================================================================

export async function summarize_text(params: {
  text: string
  maxLength?: number
  style?: string
}): Promise<{ summary: string; style: string; wordCount: number }> {
  const style = params.style ?? 'paragraph'
  const maxLength = params.maxLength ?? 150

  const styleInstructions: Record<string, string> = {
    bullet_points: 'Format as concise bullet points.',
    executive: 'Write an executive summary highlighting business impact.',
    paragraph: 'Write a cohesive paragraph.',
  }

  const instruction = styleInstructions[style] ?? 'Write a cohesive paragraph.'
  const prompt = `Summarize the following text in approximately ${maxLength} words. ${instruction}\n\nText:\n${params.text}\n\nSummary:`

  const summary = await callLLM(prompt)
  return { summary, style, wordCount: summary.split(/\s+/).length }
}

export async function extract_key_points(params: {
  text: string
  maxPoints?: number
}): Promise<{ keyPoints: string[] }> {
  const maxPoints = params.maxPoints ?? 5
  const prompt = `Extract exactly ${maxPoints} key points from this text. Return as a JSON array of strings.\n\nText:\n${params.text}\n\nKey points (JSON array):`

  const result = await callLLM(prompt)
  try {
    const jsonMatch = result.match(/\[[\s\S]*\]/)
    const points: string[] = jsonMatch ? JSON.parse(jsonMatch[0]) : [result]
    return { keyPoints: points.slice(0, maxPoints) }
  } catch {
    return { keyPoints: [result] }
  }
}

export async function summarize_conversation(params: {
  messages: Array<{ role: string; content: string }>
  focus?: string
}): Promise<{ summary: string; messageCount: number }> {
  const transcript = params.messages.map(m => `${m.role}: ${m.content}`).join('\n')
  const focusStr = params.focus ? ` Focus particularly on: ${params.focus}.` : ''
  const prompt = `Summarize this conversation concisely.${focusStr}\n\nConversation:\n${transcript}\n\nSummary:`

  const summary = await callLLM(prompt)
  return { summary, messageCount: params.messages.length }
}

export async function tldr(params: {
  text: string
}): Promise<{ tldr: string }> {
  const prompt = `Write a single sentence TL;DR for this text:\n\n${params.text}\n\nTL;DR:`
  const result = await callLLM(prompt)
  return { tldr: result.trim() }
}
