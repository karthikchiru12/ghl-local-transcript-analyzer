import type { GhlAnalysisInput, GhlSource, TranscriptRole, TranscriptTurn } from '../shared/types'
import { redactSensitiveText } from '../shared/redaction'

type UnknownRecord = Record<string, unknown>

function asRecord(value: unknown): UnknownRecord | undefined {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function normalizeRole(value: unknown): TranscriptRole {
  const role = String(value ?? '').toLowerCase()
  if (/system/.test(role)) return 'system'
  if (/user|customer|contact|human|lead|caller|inbound/.test(role)) return 'user'
  if (/assistant|ai|agent|bot|outbound/.test(role)) return 'assistant'
  return 'unknown'
}

function safeText(value: string, redact: boolean): string {
  return redact ? redactSensitiveText(value) : value
}

function asContent(value: unknown): string | undefined {
  const direct = asString(value)
  if (direct) return direct
  if (Array.isArray(value)) {
    const parts = value.map(asContent).filter((part): part is string => Boolean(part))
    return parts.length ? parts.join('\n') : undefined
  }
  const record = asRecord(value)
  if (!record) return undefined
  return asString(record.text) ?? asString(record.content) ?? asString(record.message) ?? asString(record.value)
}

export function normalizeTurns(value: unknown, redact: boolean): TranscriptTurn[] {
  if (typeof value === 'string') {
    return value
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((content) => ({ role: normalizeRole(content.split(':')[0]), content: safeText(content, redact) }))
  }

  if (!Array.isArray(value)) return []
  return value.flatMap((item): TranscriptTurn[] => {
    const record = asRecord(item)
    if (!record) return []
    const content = asContent(record.content) ?? asContent(record.message) ?? asContent(record.text) ?? asContent(record.body) ?? asContent(record.transcript)
    if (!content) return []
    const timestamp = asString(record.timestamp) ?? asString(record.createdAt) ?? asString(record.dateAdded)
    return [{
      role: normalizeRole(record.role ?? record.sender ?? record.speaker ?? record.type ?? record.direction),
      content: safeText(content, redact),
      timestamp,
    }]
  })
}

export function normalizeConversationGeneration(
  generation: unknown,
  messages: unknown,
  ids: { locationId: string; interactionId: string; messageId?: string; conversationId?: string },
  redact: boolean,
): GhlAnalysisInput {
  const record = asRecord(generation) ?? {}
  const prompt = asString(record.prompt) ?? ''
  const history = normalizeTurns(record.history, redact)
  const fallbackMessages = normalizeTurns(asRecord(messages)?.messages ?? messages, redact)

  return {
    source: 'conversation-ai',
    locationId: ids.locationId,
    interactionId: ids.interactionId,
    messageId: ids.messageId,
    conversationId: ids.conversationId,
    agentId: asString(record.agentId),
    systemPrompt: safeText(prompt, redact),
    transcript: history.length > 0 ? history : fallbackMessages,
    metadata: {
      intent: record.intent,
      mode: record.mode,
      website: record.website,
      hasFaqs: Array.isArray(record.faqs) ? record.faqs.length > 0 : Boolean(record.faqs),
      hasActionLogs: Array.isArray(record.actionLogs) ? record.actionLogs.length > 0 : Boolean(record.actionLogs),
      responseMessage: typeof record.responseMessage === 'string' ? safeText(record.responseMessage, redact) : record.responseMessage,
    },
  }
}

export function normalizeVoiceCall(
  call: unknown,
  agent: unknown,
  ids: { locationId: string; interactionId: string; callId?: string },
  redact: boolean,
): GhlAnalysisInput {
  const callRecord = asRecord(call) ?? {}
  const agentRecord = asRecord(agent) ?? {}
  const prompt = asString(agentRecord.agentPrompt) ?? ''
  return {
    source: 'voice-ai',
    locationId: ids.locationId,
    interactionId: ids.interactionId,
    agentId: asString(callRecord.agentId) ?? asString(agentRecord.id),
    agentName: asString(agentRecord.agentName),
    messageId: asString(callRecord.messageId),
    systemPrompt: safeText(prompt, redact),
    transcript: normalizeTurns(callRecord.transcript ?? callRecord.translation, redact),
    metadata: {
      callId: ids.callId,
      contactIdPresent: Boolean(callRecord.contactId),
      createdAt: callRecord.createdAt,
      duration: callRecord.duration,
      summary: typeof callRecord.summary === 'string' ? safeText(callRecord.summary, redact) : callRecord.summary,
      hasExtractedData: Boolean(callRecord.extractedData),
      hasExecutedCallActions: Array.isArray(callRecord.executedCallActions) ? callRecord.executedCallActions.length > 0 : Boolean(callRecord.executedCallActions),
    },
  }
}

const USER_VALUE_KEYS = new Set([
  'input',
  'userinput',
  'request',
  'query',
  'userquery',
  'userqueries',
  'question',
  'customermessage',
  'usermessage',
  'humanmessage',
  'callermessage',
])
const ASSISTANT_VALUE_KEYS = new Set([
  'output',
  'response',
  'airesponse',
  'airesponses',
  'answer',
  'agentresponse',
  'agentmessage',
  'assistantmessage',
  'botmessage',
])
const CONTENT_KEYS = new Set(['content', 'message', 'text', 'body', 'utterance', 'transcript'])

function compactKey(value: string): string {
  return value.replace(/[^a-z0-9]/gi, '').toLowerCase()
}

function roleFromKey(key: string): TranscriptRole {
  const value = compactKey(key)
  if (USER_VALUE_KEYS.has(value)) return 'user'
  if (ASSISTANT_VALUE_KEYS.has(value)) return 'assistant'
  if (value === 'systemprompt' || value === 'systemmessage') return 'system'
  return 'unknown'
}

function recordRole(record: UnknownRecord, inherited: TranscriptRole): TranscriptRole {
  const author = asRecord(record.author) ?? asRecord(record.actor) ?? {}
  const role = normalizeRole(
    record.role ??
    record.sender ??
    record.speaker ??
    record.participant ??
    record.direction ??
    record.messageType ??
    record.interactionType ??
    record.type ??
    author.role ??
    author.type ??
    author.name,
  )
  return role === 'unknown' ? inherited : role
}

function recordTimestamp(record: UnknownRecord, inherited?: string): string | undefined {
  return (
    asString(record.timestamp) ??
    asString(record.createdAt) ??
    asString(record.dateAdded) ??
    asString(record.time) ??
    inherited
  )
}

function parseJsonEnvelope(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) return value
  try {
    return JSON.parse(trimmed)
  } catch {
    return value
  }
}

function collectInteractionTurns(
  value: unknown,
  redact: boolean,
  inheritedRole: TranscriptRole = 'unknown',
  inheritedTimestamp?: string,
  depth = 0,
  seen = new WeakSet<object>(),
): TranscriptTurn[] {
  if (depth > 10) return []
  const parsed = parseJsonEnvelope(value)
  if (Array.isArray(parsed)) {
    return parsed.flatMap((item) => collectInteractionTurns(item, redact, inheritedRole, inheritedTimestamp, depth + 1, seen))
  }

  const record = asRecord(parsed)
  if (!record || seen.has(record)) return []
  seen.add(record)

  const role = recordRole(record, inheritedRole)
  const timestamp = recordTimestamp(record, inheritedTimestamp)
  const turns: TranscriptTurn[] = []
  const consumed = new Set<string>()

  for (const [key, child] of Object.entries(record)) {
    const keyedRole = roleFromKey(key)
    if (keyedRole === 'unknown') continue
    consumed.add(key)
    const nested = collectInteractionTurns(child, redact, keyedRole, timestamp, depth + 1, seen)
    if (nested.length) {
      turns.push(...nested)
      continue
    }
    const content = asContent(child)
    if (content) turns.push({ role: keyedRole, content: safeText(content, redact), timestamp })
  }

  for (const [key, child] of Object.entries(record)) {
    if (!CONTENT_KEYS.has(compactKey(key))) continue
    consumed.add(key)
    const envelope = parseJsonEnvelope(child)
    if (envelope !== child) {
      const nested = collectInteractionTurns(envelope, redact, role, timestamp, depth + 1, seen)
      if (nested.length) {
        turns.push(...nested)
        continue
      }
    }
    const content = asContent(child)
    if (content) turns.push({ role, content: safeText(content, redact), timestamp })
  }

  for (const [key, child] of Object.entries(record)) {
    if (consumed.has(key) || child === null || typeof child !== 'object') continue
    const childRole = roleFromKey(key)
    turns.push(...collectInteractionTurns(
      child,
      redact,
      childRole === 'unknown' ? role : childRole,
      timestamp,
      depth + 1,
      seen,
    ))
  }

  return turns
}

function deduplicateTurns(turns: TranscriptTurn[]): TranscriptTurn[] {
  const seen = new Set<string>()
  return turns.filter((turn) => {
    const content = turn.content.trim()
    if (!content) return false
    const key = `${turn.role}\u0000${content}\u0000${turn.timestamp ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function findNamedString(value: unknown, names: Set<string>, depth = 0, seen = new WeakSet<object>()): string | undefined {
  if (depth > 8) return undefined
  const record = asRecord(value)
  if (!record || seen.has(record)) return undefined
  seen.add(record)
  for (const [key, child] of Object.entries(record)) {
    if (names.has(compactKey(key))) {
      const content = asContent(child)
      if (content) return content
    }
  }
  for (const child of Object.values(record)) {
    if (typeof child !== 'object' || child === null) continue
    const found = Array.isArray(child)
      ? child.map((item) => findNamedString(item, names, depth + 1, seen)).find(Boolean)
      : findNamedString(child, names, depth + 1, seen)
    if (found) return found
  }
  return undefined
}

function responseShape(value: unknown): string[] {
  const paths = new Set<string>()
  const seen = new WeakSet<object>()
  const visit = (current: unknown, prefix: string, depth: number): void => {
    if (depth > 5 || paths.size >= 40) return
    if (Array.isArray(current)) {
      const path = `${prefix}[]`
      paths.add(path)
      for (const item of current.slice(0, 2)) visit(item, path, depth + 1)
      return
    }
    const record = asRecord(current)
    if (!record || seen.has(record)) return
    seen.add(record)
    for (const [key, child] of Object.entries(record)) {
      if (paths.size >= 40) return
      const path = prefix ? `${prefix}.${key}` : key
      paths.add(path)
      if (typeof child === 'object' && child !== null) visit(child, path, depth + 1)
    }
  }
  visit(value, '', 0)
  return Array.from(paths)
}

export function normalizeAgentLogInteractions(
  response: unknown,
  ids: { locationId: string; interactionId: string; callId?: string },
  redact: boolean,
): GhlAnalysisInput {
  const allTurns = deduplicateTurns(collectInteractionTurns(response, redact))
  const systemPrompt =
    findNamedString(response, new Set(['systemprompt', 'agentprompt', 'prompt', 'instructions'])) ??
    allTurns.find((turn) => turn.role === 'system')?.content ??
    ''
  const transcript = allTurns.filter((turn) => turn.role !== 'system')

  return {
    source: 'agent-logs',
    locationId: ids.locationId,
    interactionId: ids.interactionId,
    agentId: findNamedString(response, new Set(['agentid'])),
    agentName: findNamedString(response, new Set(['agentname'])),
    systemPrompt: safeText(systemPrompt, redact),
    transcript,
    metadata: {
      callId: ids.callId,
      endpoint: 'agent-logs/interactions',
      responseShape: responseShape(response),
    },
  }
}

export function mergeVisibleFallback(input: GhlAnalysisInput, fallback: Partial<GhlAnalysisInput>, source: GhlSource): GhlAnalysisInput {
  return {
    ...input,
    source,
    agentName: input.agentName ?? fallback.agentName,
    systemPrompt: input.systemPrompt || fallback.systemPrompt || '',
    transcript: input.transcript.length > 0 ? input.transcript : fallback.transcript ?? [],
    metadata: { ...fallback.metadata, ...input.metadata, usedVisibleFallback: input.transcript.length === 0 || !input.systemPrompt },
  }
}
