import type { ExtractionStatus, GhlAnalysisInput, GhlIdentifiers } from '../shared/types'
import { mergeVisibleFallback, normalizeAgentLogInteractions, normalizeConversationGeneration, normalizeVoiceCall } from './normalize'

const BASE_URL = 'https://services.leadconnectorhq.com'
const VERSION = 'v3'

export class GhlApiError extends Error {
  constructor(readonly status: ExtractionStatus, message: string) {
    super(message)
  }
}

function buildUrl(path: string, params?: Record<string, string | undefined>): string {
  const url = new URL(path, BASE_URL)
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value) url.searchParams.set(key, value)
  }
  return url.href
}

function requireToken(token: string | undefined): string {
  if (!token) throw new GhlApiError('missing-token', 'No authenticated Agent Logs response or API token was available.')
  return token
}

async function readJson(url: string, token: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Version: VERSION },
    signal,
  })
  if (response.status === 401) throw new GhlApiError('token-rejected', 'Your GHL session expired. Refresh the page and try again.')
  if (response.status === 403) throw new GhlApiError('permission-denied', 'Your GHL account cannot read this agent log.')
  if (!response.ok) throw new GhlApiError('network-error', `GHL returned HTTP ${response.status}.`)
  return response.json()
}

export async function fetchGhlAnalysisInput(
  ids: GhlIdentifiers,
  token: string | undefined,
  visibleFallback: Partial<GhlAnalysisInput>,
  redactSensitiveData: boolean,
  capturedAgentLogResponse?: unknown,
  signal?: AbortSignal,
): Promise<GhlAnalysisInput> {
  if (!ids.locationId) throw new GhlApiError('missing-location', 'Could not find the location ID on this page.')
  if (!ids.interactionId) throw new GhlApiError('missing-interaction', 'Could not find the call or conversation ID on this page.')

  if (ids.source === 'conversation-ai') {
    if (!ids.messageId) throw new GhlApiError('missing-interaction', 'Could not find the Conversation AI message ID.')
    const generation = await readJson(buildUrl('/conversation-ai/generations', { messageId: ids.messageId, source: 'conversation' }), requireToken(token), signal)
    let messages: unknown
    if (ids.conversationId) {
      try {
        messages = await readJson(buildUrl(`/conversations/${encodeURIComponent(ids.conversationId)}/messages`), requireToken(token), signal)
      } catch (error) {
        if (error instanceof GhlApiError && ['token-rejected', 'permission-denied'].includes(error.status)) throw error
      }
    }
    return mergeVisibleFallback(
      normalizeConversationGeneration(generation, messages, {
        locationId: ids.locationId,
        interactionId: ids.interactionId,
        messageId: ids.messageId,
        conversationId: ids.conversationId,
      }, redactSensitiveData),
      visibleFallback,
      'conversation-ai',
    )
  }

  if (ids.source === 'agent-logs') {
    if (!ids.callId) throw new GhlApiError('missing-interaction', 'Could not find the Agent Logs call ID.')
    const interactions = capturedAgentLogResponse !== undefined
      ? capturedAgentLogResponse
      : await readJson(
      buildUrl(`/agent-logs/logs/${encodeURIComponent(ids.callId)}/interactions`, {
        locationId: ids.locationId,
        page: '1',
        limit: '50',
      }),
      requireToken(token),
      signal,
    )
    return mergeVisibleFallback(
      normalizeAgentLogInteractions(interactions, {
        locationId: ids.locationId,
        interactionId: ids.interactionId,
        callId: ids.callId,
      }, redactSensitiveData),
      visibleFallback,
      'agent-logs',
    )
  }

  if (!ids.callId) throw new GhlApiError('missing-interaction', 'Could not find the Voice AI call ID.')
  const call = await readJson(buildUrl(`/voice-ai/dashboard/call-logs/${encodeURIComponent(ids.callId)}`, { locationId: ids.locationId }), requireToken(token), signal)
  const callRecord = typeof call === 'object' && call !== null ? call as Record<string, unknown> : {}
  const agentId = ids.agentId ?? (callRecord.agentId ? String(callRecord.agentId) : undefined)
  const agent = agentId
    ? await readJson(buildUrl(`/voice-ai/agents/${encodeURIComponent(agentId)}`, { locationId: ids.locationId }), requireToken(token), signal)
    : undefined
  return mergeVisibleFallback(
    normalizeVoiceCall(call, agent, { locationId: ids.locationId, interactionId: ids.interactionId, callId: ids.callId }, redactSensitiveData),
    visibleFallback,
    'voice-ai',
  )
}

export function validateAnalysisInput(input: GhlAnalysisInput): void {
  if (!input.transcript.length) throw new GhlApiError('transcript-unavailable', 'No conversation turns were found in this agent log.')
  if (input.source !== 'agent-logs' && !input.systemPrompt.trim()) {
    throw new GhlApiError('prompt-unavailable', 'The agent system prompt was not available.')
  }
}
