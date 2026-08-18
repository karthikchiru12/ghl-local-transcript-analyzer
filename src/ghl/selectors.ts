export const SELECTORS = {
  buttonHost: [
    '[data-testid*="conversation"]',
    '[data-testid*="voice"]',
    'main',
    '[role="main"]',
    'body',
  ],
  conversationMessages: [
    '[data-testid*="message"]',
    '[class*="message"]',
    '[class*="Message"]',
    '[role="listitem"]',
  ],
  transcriptTurns: [
    '[data-testid*="transcript"] [data-testid*="turn"]',
    '[class*="transcript"] [class*="turn"]',
    '[class*="Transcript"] [class*="Turn"]',
    '[data-testid*="message"]',
  ],
  agentName: ['[data-testid*="agent-name"]', '[class*="agent-name"]', '[class*="AgentName"]'],
} as const

export function firstElement(documentRef: Document, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    const element = documentRef.querySelector(selector)
    if (element) return element
  }
  return null
}

export function allElements(documentRef: Document, selectors: readonly string[]): Element[] {
  for (const selector of selectors) {
    const elements = Array.from(documentRef.querySelectorAll(selector))
    if (elements.length > 0) return elements
  }
  return []
}
