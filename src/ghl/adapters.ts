import type { GhlAnalysisInput, GhlIdentifiers, GhlSource, TranscriptTurn } from '../shared/types'
import { allElements, firstElement, SELECTORS } from './selectors'
import { parseLocationId, parseUrlIdentifiers } from './url'

export interface GhlPageAdapter {
  id: GhlSource
  supports(url: URL, documentRef: Document): boolean
  extractIdentifiers(url: URL, documentRef: Document): Promise<GhlIdentifiers>
  extractVisibleFallback(documentRef: Document): Promise<Partial<GhlAnalysisInput>>
}

function textOf(element: Element | null): string | undefined {
  const value = element?.textContent?.replace(/\s+/g, ' ').trim()
  return value || undefined
}

function visibleTurns(documentRef: Document, selectors: readonly string[]): TranscriptTurn[] {
  return allElements(documentRef, selectors)
    .map((element) => textOf(element))
    .filter((value): value is string => Boolean(value))
    .slice(-80)
    .map((content) => ({
      role: content.match(/^(ai|assistant|agent)\b/i) ? 'assistant' : content.match(/^(you|customer|contact|user)\b/i) ? 'user' : 'unknown',
      content,
    }))
}

function requireSource(ids: Partial<GhlIdentifiers>, source: GhlSource): GhlIdentifiers {
  return {
    source,
    locationId: ids.locationId,
    interactionId: ids.interactionId,
    messageId: ids.messageId,
    conversationId: ids.conversationId,
    callId: ids.callId,
    agentId: ids.agentId,
    url: ids.url ?? location.href,
  }
}

async function transcriptFallback(documentRef: Document, source: string): Promise<Partial<GhlAnalysisInput>> {
  return {
    agentName: textOf(firstElement(documentRef, SELECTORS.agentName)),
    transcript: visibleTurns(documentRef, SELECTORS.transcriptTurns),
    metadata: { fallbackSource: source },
  }
}

export const agentLogsAdapter: GhlPageAdapter = {
  id: 'agent-logs',
  supports(url): boolean {
    return parseUrlIdentifiers(url).source === 'agent-logs'
  },
  async extractIdentifiers(url): Promise<GhlIdentifiers> {
    const ids = parseUrlIdentifiers(url)
    return requireSource({ ...ids, locationId: ids.locationId ?? parseLocationId(url), interactionId: ids.callId ?? ids.interactionId }, 'agent-logs')
  },
  async extractVisibleFallback(documentRef): Promise<Partial<GhlAnalysisInput>> {
    return transcriptFallback(documentRef, 'visible-agent-logs-dom')
  },
}

export const conversationAiAdapter: GhlPageAdapter = {
  id: 'conversation-ai',
  supports(url): boolean {
    return parseUrlIdentifiers(url).source === 'conversation-ai'
  },
  async extractIdentifiers(url): Promise<GhlIdentifiers> {
    const ids = parseUrlIdentifiers(url)
    return requireSource(
      { ...ids, locationId: ids.locationId ?? parseLocationId(url), interactionId: ids.messageId ?? ids.conversationId ?? ids.interactionId },
      'conversation-ai',
    )
  },
  async extractVisibleFallback(documentRef): Promise<Partial<GhlAnalysisInput>> {
    return {
      agentName: textOf(firstElement(documentRef, SELECTORS.agentName)),
      transcript: visibleTurns(documentRef, SELECTORS.conversationMessages),
      metadata: { fallbackSource: 'visible-conversation-dom' },
    }
  },
}

export const voiceAiAdapter: GhlPageAdapter = {
  id: 'voice-ai',
  supports(url): boolean {
    return parseUrlIdentifiers(url).source === 'voice-ai'
  },
  async extractIdentifiers(url): Promise<GhlIdentifiers> {
    const ids = parseUrlIdentifiers(url)
    return requireSource({ ...ids, locationId: ids.locationId ?? parseLocationId(url), interactionId: ids.callId ?? ids.interactionId }, 'voice-ai')
  },
  async extractVisibleFallback(documentRef): Promise<Partial<GhlAnalysisInput>> {
    return transcriptFallback(documentRef, 'visible-voice-dom')
  },
}

export const PAGE_ADAPTERS: GhlPageAdapter[] = [agentLogsAdapter, conversationAiAdapter, voiceAiAdapter]

export function selectPageAdapter(url: URL, documentRef: Document): GhlPageAdapter | undefined {
  return PAGE_ADAPTERS.find((adapter) => adapter.supports(url, documentRef))
}
