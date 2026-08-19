export type GhlSource = 'conversation-ai' | 'voice-ai' | 'agent-logs'
export type TranscriptRole = 'user' | 'assistant' | 'system' | 'unknown'
export type AnalysisOutputFormat = 'markdown' | 'text' | 'json'
export type LocalModel = 'granite-350m' | 'qwen-3.5-0.8b'

export interface TranscriptTurn {
  role: TranscriptRole
  content: string
  timestamp?: string
}

export interface GhlIdentifiers {
  source: GhlSource
  locationId?: string
  interactionId?: string
  messageId?: string
  conversationId?: string
  callId?: string
  agentId?: string
  url: string
}

export interface GhlAnalysisInput {
  source: GhlSource
  locationId: string
  agentId?: string
  interactionId: string
  messageId?: string
  conversationId?: string
  agentName?: string
  systemPrompt: string
  transcript: TranscriptTurn[]
  metadata: Record<string, unknown>
}

export interface AnalysisTemplate {
  id: string
  name: string
  instruction: string
  outputFormat: AnalysisOutputFormat
  enabled: boolean
  schema?: Record<string, unknown>
}

export interface ExtensionSettings {
  apiBaseUrl: string
  model: LocalModel
  redactSensitiveData: boolean
  safeInputTokenBudget: number
  maxNewTokens: number
  templates: AnalysisTemplate[]
}

export type ExtractionStatus =
  | 'ok'
  | 'unsupported-page'
  | 'missing-location'
  | 'missing-interaction'
  | 'missing-token'
  | 'token-rejected'
  | 'permission-denied'
  | 'transcript-unavailable'
  | 'prompt-unavailable'
  | 'network-error'
  | 'unknown-error'

export interface ExtractionResult {
  status: ExtractionStatus
  input?: GhlAnalysisInput
  warnings: string[]
  message?: string
}

export interface AnalyzeClickedMessage {
  type: 'ANALYZE_CLICKED'
  identifiers: GhlIdentifiers
  visibleFallback: Partial<GhlAnalysisInput>
  capturedAgentLogResponse?: unknown
  observedApiBaseUrl?: string
}

export interface AnalysisInputMessage {
  type: 'ANALYSIS_INPUT_READY'
  result: ExtractionResult
}

export interface GetLatestInputMessage {
  type: 'GET_LATEST_ANALYSIS_INPUT'
}

export type RuntimeMessage = AnalyzeClickedMessage | AnalysisInputMessage | GetLatestInputMessage
