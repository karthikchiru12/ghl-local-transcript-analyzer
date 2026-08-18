export interface JsonValidationResult {
  ok: boolean
  value?: unknown
  error?: string
}

export function extractFirstJson(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced?.[1]) return fenced[1].trim()
  const objectStart = text.indexOf('{')
  const arrayStart = text.indexOf('[')
  const start = objectStart === -1 ? arrayStart : arrayStart === -1 ? objectStart : Math.min(objectStart, arrayStart)
  if (start === -1) return null
  const endChar = text[start] === '{' ? '}' : ']'
  const end = text.lastIndexOf(endChar)
  return end > start ? text.slice(start, end + 1) : null
}

export function parseJsonOutput(text: string): JsonValidationResult {
  const json = extractFirstJson(text)
  if (!json) return { ok: false, error: 'No JSON object or array found in the model output.' }
  try {
    return { ok: true, value: JSON.parse(json) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Invalid JSON.' }
  }
}

export function validateSimpleSchema(value: unknown, schema?: Record<string, unknown>): JsonValidationResult {
  if (!schema) return { ok: true, value }
  if (schema.type === 'object' && (typeof value !== 'object' || value === null || Array.isArray(value))) {
    return { ok: false, error: 'Expected a JSON object.' }
  }
  const required = Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === 'string') : []
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    const missing = required.filter((key) => !(key in record))
    if (missing.length > 0) return { ok: false, error: `Missing required keys: ${missing.join(', ')}` }
  }
  return { ok: true, value }
}
