type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null
}

function maybeParseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

export function extractAccessTokenFromFirebaseValue(value: unknown): string | undefined {
  const parsed = maybeParseJson(value)
  const root = isRecord(parsed) ? parsed : undefined
  if (!root) return undefined
  const token = isRecord(root.stsTokenManager) ? root.stsTokenManager.accessToken : undefined
  return typeof token === 'string' && token.length > 20 ? token : undefined
}
