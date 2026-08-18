import type { GhlIdentifiers, GhlSource } from '../shared/types'

const SUPPORTED_HOSTS = ['app.gohighlevel.com', 'app.leadconnectorhq.com']
const AGENT_LOG_PAGE = /\/v2\/location\/[^/]+\/ai-agents\/agent-logs\/log\/[^/?]+/i

export function isSupportedGhlHost(hostname: string): boolean {
  return SUPPORTED_HOSTS.includes(hostname) || hostname.endsWith('.leadconnectorhq.com')
}

export function isSupportedGhlPage(url: URL): boolean {
  return isSupportedGhlHost(url.hostname) || AGENT_LOG_PAGE.test(url.pathname)
}

export function parseLocationId(url: URL): string | undefined {
  const match = url.pathname.match(/\/v2\/location\/([^/]+)/i)
  return match?.[1] ? decodeURIComponent(match[1]) : url.searchParams.get('locationId') ?? undefined
}

export function inferSource(url: URL): GhlSource | undefined {
  const value = `${url.pathname} ${url.search}`.toLowerCase()
  if (value.includes('ai-agents/agent-logs') || value.includes('/agent-logs/logs/')) return 'agent-logs'
  if (value.includes('voice-ai') || value.includes('call-log') || value.includes('call_logs')) return 'voice-ai'
  if (value.includes('conversation-ai') || value.includes('conversations') || value.includes('messageid=')) return 'conversation-ai'
  return undefined
}

export function parseUrlIdentifiers(url: URL): Partial<GhlIdentifiers> {
  const source = inferSource(url)
  const locationId = parseLocationId(url)
  const messageId = url.searchParams.get('messageId') ?? url.searchParams.get('message_id') ?? undefined
  const conversationId =
    url.searchParams.get('conversationId') ??
    url.searchParams.get('conversation_id') ??
    url.pathname.match(/\/conversations\/([^/?]+)/i)?.[1]
  const callId =
    url.searchParams.get('callId') ??
    url.searchParams.get('call_id') ??
    url.pathname.match(/\/agent-logs\/log\/([^/?]+)/i)?.[1] ??
    url.pathname.match(/\/agent-logs\/logs\/([^/?]+)\/interactions/i)?.[1] ??
    url.pathname.match(/\/(?:call-logs|call_logs|calls)\/([^/?]+)/i)?.[1]

  return {
    source,
    locationId,
    messageId,
    conversationId: conversationId ? decodeURIComponent(conversationId) : undefined,
    callId: callId ? decodeURIComponent(callId) : undefined,
    interactionId: callId ?? messageId ?? conversationId ?? undefined,
    url: url.href,
  }
}
