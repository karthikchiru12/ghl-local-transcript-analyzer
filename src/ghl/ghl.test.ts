import { describe, expect, it } from 'vitest'
import { agentLogsAdapter, conversationAiAdapter, selectPageAdapter, voiceAiAdapter } from './adapters'
import { fetchGhlAnalysisInput } from './api-client'
import { extractAccessTokenFromFirebaseValue } from './firebase-token'
import { normalizeAgentLogInteractions, normalizeConversationGeneration, normalizeRole, normalizeTurns, normalizeVoiceCall } from './normalize'
import { isSupportedGhlPage, parseLocationId, parseUrlIdentifiers } from './url'

const token = 'mock-access-token-with-enough-length'

describe('GHL URL parsing and adapters', () => {
  it('parses location IDs from v2 routes', () => {
    expect(parseLocationId(new URL('https://app.gohighlevel.com/v2/location/loc_123/conversations'))).toBe('loc_123')
  })

  it('parses agent log identifiers on a white-labelled host', () => {
    const url = new URL('https://app.example.com/v2/location/location_test_123/ai-agents/agent-logs/log/call_test_456')
    expect(parseUrlIdentifiers(url)).toMatchObject({
      source: 'agent-logs',
      locationId: 'location_test_123',
      callId: 'call_test_456',
      interactionId: 'call_test_456',
    })
    expect(isSupportedGhlPage(url)).toBe(true)
    expect(isSupportedGhlPage(new URL('https://voice.example.test/v2/location/loc/voice-ai/dashboard/call-logs/call'))).toBe(true)
    expect(isSupportedGhlPage(new URL('https://chat.example.test/v2/location/loc/conversations/conv?messageId=msg'))).toBe(true)
  })

  it('parses the interactions request URL', () => {
    const url = new URL('https://services.leadconnectorhq.com/agent-logs/logs/call_123/interactions?locationId=loc_123&page=1&limit=50')
    expect(parseUrlIdentifiers(url)).toMatchObject({ source: 'agent-logs', locationId: 'loc_123', callId: 'call_123' })
  })

  it('selects each adapter', () => {
    const documentRef = {} as Document
    expect(selectPageAdapter(new URL('https://brand.example/v2/location/loc/ai-agents/agent-logs/log/call'), documentRef)?.id).toBe(agentLogsAdapter.id)
    expect(selectPageAdapter(new URL('https://app.gohighlevel.com/v2/location/loc/conversations/conv?messageId=msg'), documentRef)?.id).toBe(conversationAiAdapter.id)
    expect(selectPageAdapter(new URL('https://app.gohighlevel.com/v2/location/loc/voice-ai/dashboard/call-logs/call'), documentRef)?.id).toBe(voiceAiAdapter.id)
  })
})

describe('Firebase token parsing', () => {
  it('extracts access token without using a refresh token', () => {
    expect(extractAccessTokenFromFirebaseValue({ stsTokenManager: { accessToken: token, refreshToken: 'do-not-read' } })).toBe(token)
    expect(extractAccessTokenFromFirebaseValue(JSON.stringify({ stsTokenManager: { accessToken: token } }))).toBe(token)
  })
})

describe('normalization', () => {
  it('normalizes roles and redacts sensitive text', () => {
    expect(normalizeRole('caller')).toBe('user')
    expect(normalizeRole('agent')).toBe('assistant')
    const turns = normalizeTurns([{ role: 'customer', message: 'Call 555-222-3333 or jane@example.test' }], true)
    expect(turns[0]?.content).toContain('[redacted-phone]')
    expect(turns[0]?.content).toContain('[redacted-email]')
  })

  it('normalizes agent-log input and response pairs', () => {
    const input = normalizeAgentLogInteractions({
      data: { interactions: [
        { input: 'I need an appointment', response: 'What day works?', createdAt: '2026-08-15T10:00:00Z' },
        { role: 'system', content: 'Book qualified callers' },
        { type: 'AGENT_MESSAGE', data: { content: [{ text: 'Confirmed' }] } },
      ] },
    }, { locationId: 'loc', interactionId: 'call', callId: 'call' }, false)
    expect(input.systemPrompt).toBe('Book qualified callers')
    expect(input.transcript.map((turn) => turn.role)).toEqual(['user', 'assistant', 'assistant'])
  })

  it('normalizes the Agent Logs userQuery and aiResponse payload', () => {
    const input = normalizeAgentLogInteractions({
      status: 'success',
      interactions: [
        { timestamp: '2026-07-07 08:32:54.788', userQuery: '', aiResponse: 'Welcome', userQueries: [], aiResponses: ['Welcome'] },
        { timestamp: '2026-07-07 08:33:02.970', userQuery: 'Book a call', aiResponse: 'What day?', userQueries: ['Book a call'], aiResponses: ['What day?'] },
      ],
    }, { locationId: 'loc', interactionId: 'call', callId: 'call' }, false)
    expect(input.transcript.map((turn) => [turn.role, turn.content])).toEqual([
      ['assistant', 'Welcome'],
      ['user', 'Book a call'],
      ['assistant', 'What day?'],
    ])
  })

  it('uses a captured agent-log response without an API token', async () => {
    const input = await fetchGhlAnalysisInput(
      { source: 'agent-logs', locationId: 'loc', interactionId: 'call', callId: 'call', url: 'https://brand.example' },
      undefined,
      {},
      false,
      { interactions: [{ role: 'USER_MESSAGE', content: 'Hello' }, { role: 'AGENT_MESSAGE', content: 'Hi' }] },
    )
    expect(input.transcript.map((turn) => turn.role)).toEqual(['user', 'assistant'])
  })

  it('normalizes existing conversation and voice payloads', () => {
    const conversation = normalizeConversationGeneration({ prompt: 'Follow policy', history: [{ role: 'user', content: 'Hi' }] }, undefined, { locationId: 'loc', interactionId: 'msg', messageId: 'msg' }, true)
    expect(conversation.systemPrompt).toBe('Follow policy')
    const voice = normalizeVoiceCall({ agentId: 'agent', transcript: [{ speaker: 'agent', text: 'Hello' }] }, { agentPrompt: 'Be helpful', agentName: 'Front Desk' }, { locationId: 'loc', interactionId: 'call', callId: 'call' }, true)
    expect(voice.agentName).toBe('Front Desk')
    expect(voice.transcript[0]?.role).toBe('assistant')
  })
})
