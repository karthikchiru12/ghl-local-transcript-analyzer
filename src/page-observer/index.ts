const RESPONSE_EVENT = '__ghl_analyzer_interactions_response_v1'
const REQUEST_EVENT = '__ghl_analyzer_interactions_request_v1'
const API_ORIGIN_EVENT = '__ghl_analyzer_api_origin_v1'
const MAX_CAPTURE_LENGTH = 8_000_000
const OBSERVED_API_PATHS = [
  /\/agent-logs\/logs\/[^/]+\/interactions/i,
  /\/conversation-ai\/generations/i,
  /\/conversations\/[^/]+\/messages/i,
  /\/voice-ai\/dashboard\/call-logs\/[^/]+/i,
  /\/voice-ai\/agents\/[^/]+/i,
]
let latestCapture = ''
let latestApiUrl = ''

function targetUrl(value: string): URL | undefined {
  try {
    const url = new URL(value, location.href)
    if (!['http:', 'https:'].includes(url.protocol)) return undefined
    return OBSERVED_API_PATHS.some((pattern) => pattern.test(url.pathname)) ? url : undefined
  } catch {
    return undefined
  }
}

function isAgentLogInteractions(url: URL): boolean {
  return /\/agent-logs\/logs\/[^/]+\/interactions/i.test(url.pathname)
}

function publishApiUrl(url: URL): void {
  latestApiUrl = url.href
  window.dispatchEvent(new CustomEvent(API_ORIGIN_EVENT, { detail: latestApiUrl }))
}

function publishResponse(url: URL, data: unknown): void {
  try {
    const detail = JSON.stringify({ url: url.href, data })
    if (detail.length > MAX_CAPTURE_LENGTH) return
    latestCapture = detail
    window.dispatchEvent(new CustomEvent(RESPONSE_EVENT, { detail }))
  } catch {
    // Ignore malformed or non-serializable responses.
  }
}

async function inspectFetchResponse(url: URL, response: Response): Promise<void> {
  if (!response.ok || !isAgentLogInteractions(url)) return
  try {
    const text = await response.clone().text()
    if (!text || text.length > MAX_CAPTURE_LENGTH) return
    publishResponse(url, JSON.parse(text))
  } catch {
    // The page receives the original response unchanged.
  }
}

const originalFetch = window.fetch.bind(window)
window.fetch = async (...args: Parameters<typeof window.fetch>): Promise<Response> => {
  const input = args[0]
  const value = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = targetUrl(value)
  if (url) publishApiUrl(url)
  const response = await originalFetch(...args)
  if (url) void inspectFetchResponse(url, response)
  return response
}

const xhrUrls = new WeakMap<XMLHttpRequest, URL>()
const originalOpen = XMLHttpRequest.prototype.open
const originalSend = XMLHttpRequest.prototype.send

XMLHttpRequest.prototype.open = function patchedOpen(
  method: string,
  urlValue: string | URL,
  async: boolean = true,
  username?: string | null,
  password?: string | null,
): void {
  const url = method.toUpperCase() === 'GET' ? targetUrl(String(urlValue)) : undefined
  if (url) {
    xhrUrls.set(this, url)
    publishApiUrl(url)
  }
  originalOpen.call(this, method, urlValue, async, username, password)
}

XMLHttpRequest.prototype.send = function patchedSend(body?: XMLHttpRequestBodyInit | null): void {
  const url = xhrUrls.get(this)
  if (url && isAgentLogInteractions(url)) {
    this.addEventListener('load', () => {
      if (this.status < 200 || this.status >= 300) return
      try {
        const data = this.responseType === 'json' ? this.response : JSON.parse(this.responseText)
        publishResponse(url, data)
      } catch {
        // The page receives the original response unchanged.
      }
    }, { once: true })
  }
  originalSend.call(this, body)
}

window.addEventListener(REQUEST_EVENT, () => {
  if (latestApiUrl) window.dispatchEvent(new CustomEvent(API_ORIGIN_EVENT, { detail: latestApiUrl }))
  if (latestCapture) window.dispatchEvent(new CustomEvent(RESPONSE_EVENT, { detail: latestCapture }))
})
