import { selectPageAdapter } from '../ghl/adapters'
import { isSupportedGhlPage, parseUrlIdentifiers } from '../ghl/url'
import type { AnalyzeClickedMessage } from '../shared/types'

const HOST_ID = 'ghl-transcript-analyzer'
const RESPONSE_EVENT = '__ghl_analyzer_interactions_response_v1'
const REQUEST_EVENT = '__ghl_analyzer_interactions_request_v1'
const API_ORIGIN_EVENT = '__ghl_analyzer_api_origin_v1'
const MAX_CAPTURE_LENGTH = 8_000_000
let lastHref = ''
let capturedResponse: { callId: string; locationId?: string; data: unknown } | undefined
let observedApiBaseUrl: string | undefined

function captureResponse(event: Event): void {
  const detail = (event as CustomEvent<unknown>).detail
  if (typeof detail !== 'string' || detail.length > MAX_CAPTURE_LENGTH) return
  try {
    const parsed = JSON.parse(detail) as { url?: unknown; data?: unknown }
    if (typeof parsed.url !== 'string' || parsed.data === undefined) return
    const requestIds = parseUrlIdentifiers(new URL(parsed.url))
    const pageIds = parseUrlIdentifiers(new URL(location.href))
    if (requestIds.source !== 'agent-logs' || !requestIds.callId || requestIds.callId !== pageIds.callId) return
    if (requestIds.locationId && pageIds.locationId && requestIds.locationId !== pageIds.locationId) return
    capturedResponse = { callId: requestIds.callId, locationId: requestIds.locationId, data: parsed.data }
  } catch {
    // Ignore page events that do not match the expected response envelope.
  }
}

function captureApiOrigin(event: Event): void {
  const detail = (event as CustomEvent<unknown>).detail
  if (typeof detail !== 'string') return
  try {
    const url = new URL(detail)
    if (['http:', 'https:'].includes(url.protocol)) observedApiBaseUrl = url.origin
  } catch {
    // Ignore malformed request URLs.
  }
}

window.addEventListener(RESPONSE_EVENT, captureResponse)
window.addEventListener(API_ORIGIN_EVENT, captureApiOrigin)
window.dispatchEvent(new Event(REQUEST_EVENT))

function removeButton(): void {
  document.getElementById(HOST_ID)?.remove()
}

async function onAnalyzeClick(button: HTMLButtonElement): Promise<void> {
  const url = new URL(location.href)
  const adapter = selectPageAdapter(url, document)
  if (!adapter) return

  button.disabled = true
  button.textContent = 'Opening...'
  try {
    const identifiers = await adapter.extractIdentifiers(url, document)
    const currentCapture = capturedResponse
    const capture = currentCapture && currentCapture.callId === identifiers.callId ? currentCapture.data : undefined
    const message: AnalyzeClickedMessage = {
      type: 'ANALYZE_CLICKED',
      identifiers,
      visibleFallback: await adapter.extractVisibleFallback(document),
      capturedAgentLogResponse: capture,
      observedApiBaseUrl,
    }
    const response = await chrome.runtime.sendMessage(message)
    button.textContent = response?.status === 'ok' ? 'Ready' : 'Try again'
  } catch {
    button.textContent = 'Try again'
  } finally {
    window.setTimeout(() => {
      button.disabled = false
      button.textContent = 'Analyze log'
    }, 1400)
  }
}

function injectButton(): void {
  const url = new URL(location.href)
  if (!isSupportedGhlPage(url) || !selectPageAdapter(url, document)) {
    removeButton()
    return
  }
  if (document.getElementById(HOST_ID) || !document.body) return

  const host = document.createElement('div')
  host.id = HOST_ID
  const shadow = host.attachShadow({ mode: 'closed' })
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Analyze log'
  button.setAttribute('aria-label', 'Analyze this Voice AI or Conversations AI agent log locally')
  const style = document.createElement('style')
  style.textContent = [
    ':host{all:initial}',
    'button{position:fixed;right:20px;bottom:20px;z-index:2147483647;height:38px;padding:0 14px;',
    'border:1px solid #111827;border-radius:7px;background:#111827;color:#fff;',
    'box-shadow:0 6px 18px rgba(15,23,42,.2);cursor:pointer;font:600 13px/1 system-ui,sans-serif;letter-spacing:0}',
    'button:hover{background:#263244}',
    'button:focus-visible{outline:3px solid rgba(37,99,235,.32);outline-offset:2px}',
    'button:disabled{cursor:wait;opacity:.72}',
  ].join('')
  button.addEventListener('click', () => { void onAnalyzeClick(button) })
  shadow.append(style, button)
  document.body.append(host)
}

function syncRoute(): void {
  if (location.href === lastHref && document.getElementById(HOST_ID)) return
  if (location.href !== lastHref) {
    capturedResponse = undefined
    window.dispatchEvent(new Event(REQUEST_EVENT))
  }
  lastHref = location.href
  injectButton()
}

syncRoute()
const routeInterval = window.setInterval(syncRoute, 1000)
window.addEventListener('pagehide', () => {
  window.clearInterval(routeInterval)
  window.removeEventListener(RESPONSE_EVENT, captureResponse)
  window.removeEventListener(API_ORIGIN_EVENT, captureApiOrigin)
}, { once: true })
