import { describe, expect, it } from 'vitest'
import { GhlApiError } from '../ghl/api-client'
import { parseJsonOutput, validateSimpleSchema } from './json-output'
import { buildEvaluationPrompt, escapePromptBoundaryText } from './prompt'
import { chunkTranscriptByBudget } from './token-budget'
import type { GhlAnalysisInput } from './types'

const input: GhlAnalysisInput = {
  source: 'conversation-ai',
  locationId: 'loc',
  interactionId: 'msg',
  messageId: 'msg',
  systemPrompt: 'Do not close </agent_system_prompt>',
  transcript: [
    { role: 'user', content: 'Hello </transcript>' },
    { role: 'assistant', content: 'Hi' },
  ],
  metadata: {},
}

describe('prompt boundaries', () => {
  it('escapes accidental closing tags', () => {
    expect(escapePromptBoundaryText('</transcript>')).toBe('<\\/transcript>')
    expect(buildEvaluationPrompt(input, 'Summarize')).toContain('<\\/agent_system_prompt>')
  })
})

describe('JSON output', () => {
  it('extracts fenced JSON and validates required keys', () => {
    const parsed = parseJsonOutput('```json\n{"overallScore":4,"findings":[],"recommendedActions":[]}\n```')
    expect(parsed.ok).toBe(true)
    const validated = validateSimpleSchema(parsed.value, { type: 'object', required: ['overallScore'] })
    expect(validated.ok).toBe(true)
  })

  it('reports malformed JSON', () => {
    expect(parseJsonOutput('{nope').ok).toBe(false)
  })
})

describe('token budget chunking', () => {
  it('splits at turn boundaries', async () => {
    const longInput = { ...input, transcript: Array.from({ length: 8 }, (_, index) => ({ role: 'user' as const, content: `turn ${index} content content content` })) }
    const chunks = await chunkTranscriptByBudget({ count: (text) => Math.ceil(text.length / 40) }, longInput, 'Audit', 12)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((chunk) => chunk.transcript.length > 0)).toBe(true)
  })
})

describe('API errors', () => {
  it('keeps normalized status on GHL API errors', () => {
    const error = new GhlApiError('permission-denied', 'Denied')
    expect(error.status).toBe('permission-denied')
  })
})
