import { fetchGhlAnalysisInput, GhlApiError, validateAnalysisInput } from '../ghl/api-client'
import { loadSettings } from '../shared/settings'
import type { AnalyzeClickedMessage, AnalysisInputMessage, ExtractionResult, GetLatestInputMessage, RuntimeMessage } from '../shared/types'
import { readCurrentGhlAccessTokenInPage } from './page-token'

let latestResult: ExtractionResult = {
  status: 'unsupported-page',
  warnings: [],
  message: 'Open an Agent Log and click Analyze log.',
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined)
})

function isAnalyzeMessage(message: RuntimeMessage): message is AnalyzeClickedMessage {
  return message.type === 'ANALYZE_CLICKED'
}

async function getTokenFromPage(tabId: number): Promise<string | undefined> {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: readCurrentGhlAccessTokenInPage,
    })
    return typeof result?.result === 'string' ? result.result : undefined
  } catch {
    return undefined
  }
}

function errorToResult(error: unknown): ExtractionResult {
  if (error instanceof GhlApiError) return { status: error.status, warnings: [], message: error.message }
  return { status: 'unknown-error', warnings: [], message: error instanceof Error ? error.message : 'Could not read this agent log.' }
}

async function handleAnalyze(message: AnalyzeClickedMessage, sender: chrome.runtime.MessageSender): Promise<ExtractionResult> {
  const tabId = sender.tab?.id
  if (!tabId) return { status: 'unknown-error', warnings: [], message: 'Could not identify the active tab.' }

  try {
    await chrome.sidePanel.open({ tabId })
    const capturedResponse = message.capturedAgentLogResponse
    const token = capturedResponse !== undefined ? undefined : await getTokenFromPage(tabId)
    if (!token && capturedResponse === undefined) {
      return {
        status: 'missing-token',
        warnings: [],
        message: 'Reload the extension, then reload this Agent Logs page and wait for the conversation to appear.',
      }
    }

    const settings = await loadSettings()
    const input = await fetchGhlAnalysisInput(
      message.identifiers,
      token,
      message.visibleFallback,
      settings.redactSensitiveData,
      capturedResponse,
    )
    validateAnalysisInput(input)

    const warnings: string[] = []
    if (!input.systemPrompt.trim()) warnings.push('Agent prompt was not included by the interactions response. Analysis uses the conversation only.')
    if (input.metadata.usedVisibleFallback) warnings.push('Some data came from the visible page because the response was incomplete.')
    return { status: 'ok', input, warnings }
  } catch (error) {
    return errorToResult(error)
  }
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  if (isAnalyzeMessage(message)) {
    handleAnalyze(message, sender).then((result) => {
      latestResult = result
      const panelMessage: AnalysisInputMessage = { type: 'ANALYSIS_INPUT_READY', result }
      chrome.runtime.sendMessage(panelMessage).catch(() => undefined)
      sendResponse(result)
    })
    return true
  }
  if ((message as GetLatestInputMessage).type === 'GET_LATEST_ANALYSIS_INPUT') sendResponse(latestResult)
  return false
})
