import { describe, expect, it } from 'vitest'
import { GhlApiError, normalizeApiBaseUrl } from '../ghl/api-client'
import { extractGeneratedText } from './generation-output'
import { DEFAULT_SETTINGS } from './templates'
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

describe('prompt structure', () => {
  it('uses only task instructions and conversation sections', () => {
    const prompt = buildEvaluationPrompt(input, 'Summarize')
    expect(prompt).toBe('# Task Instructions\nSummarize\n\n# Conversation to analyze\n[user] Hello </transcript>\n[assistant] Hi')
    expect(prompt).not.toContain(input.systemPrompt)
    expect(escapePromptBoundaryText('# Task Instructions')).toBe('## Task Instructions')
  })
})


describe('generation output', () => {
  it('extracts pipeline strings and chat-shaped output', () => {
    expect(extractGeneratedText([{ generated_text: 'prompt result' }], 'prompt')).toBe('result')
    expect(extractGeneratedText([{ generated_text: [{ role: 'assistant', content: '{"ok":true}' }] }], 'prompt')).toBe('{"ok":true}')
    expect(extractGeneratedText([{ other: 'value' }], 'prompt')).toBe('')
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
    const chunks = await chunkTranscriptByBudget({ count: (text) => Math.ceil(text.length / 40) }, longInput, 'Audit', 5)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((chunk) => chunk.transcript.length > 0)).toBe(true)
  })
})

describe('defaults', () => {
  it('uses one JSON metrics prompt and Granite 350M', () => {
    expect(DEFAULT_SETTINGS.model).toBe('granite-350m')
    expect(DEFAULT_SETTINGS.templates).toHaveLength(1)
    expect(DEFAULT_SETTINGS.templates[0]?.outputFormat).toBe('json')
  })

  it('normalizes API base URLs', () => {
    expect(normalizeApiBaseUrl('services.leadconnectorhq.com/')).toBe('https://services.leadconnectorhq.com')
    expect(normalizeApiBaseUrl('https://api.example.test/base/')).toBe('https://api.example.test/base')
  })
})

describe('API errors', () => {
  it('keeps normalized status on GHL API errors', () => {
    const error = new GhlApiError('permission-denied', 'Denied')
    expect(error.status).toBe('permission-denied')
  })
})
