const RESPONSE_EVENT = '__ghl_analyzer_interactions_response_v1'
const REQUEST_EVENT = '__ghl_analyzer_interactions_request_v1'
const MAX_CAPTURE_LENGTH = 8_000_000
let latestCapture = ''

function targetUrl(value: string): URL | undefined {
  try {
    const url = new URL(value, location.href)
    if (url.hostname !== 'services.leadconnectorhq.com') return undefined
    if (!/\/agent-logs\/logs\/[^/]+\/interactions/i.test(url.pathname)) return undefined
    return url
  } catch {
    return undefined
  }
}

function publish(url: URL, data: unknown): void {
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
  if (!response.ok) return
  try {
    const text = await response.clone().text()
    if (!text || text.length > MAX_CAPTURE_LENGTH) return
    publish(url, JSON.parse(text))
  } catch {
    // The page receives the original response unchanged.
  }
}

const originalFetch = window.fetch.bind(window)
window.fetch = async (...args: Parameters<typeof window.fetch>): Promise<Response> => {
  const response = await originalFetch(...args)
  const input = args[0]
  const value = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = targetUrl(value)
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
  if (url) xhrUrls.set(this, url)
  originalOpen.call(this, method, urlValue, async, username, password)
}

XMLHttpRequest.prototype.send = function patchedSend(body?: XMLHttpRequestBodyInit | null): void {
  const url = xhrUrls.get(this)
  if (url) {
    this.addEventListener('load', () => {
      if (this.status < 200 || this.status >= 300) return
      try {
        const data = this.responseType === 'json' ? this.response : JSON.parse(this.responseText)
        publish(url, data)
      } catch {
        // The page receives the original response unchanged.
      }
    }, { once: true })
  }
  originalSend.call(this, body)
}

window.addEventListener(REQUEST_EVENT, () => {
  if (latestCapture) window.dispatchEvent(new CustomEvent(RESPONSE_EVENT, { detail: latestCapture }))
})
