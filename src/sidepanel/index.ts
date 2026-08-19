import { deleteCachedModel, getLocalModelRuntime } from '../inference/granite'
import { parseJsonOutput, validateSimpleSchema } from '../shared/json-output'
import { buildEvaluationPrompt } from '../shared/prompt'
import { loadSettings } from '../shared/settings'
import { chunkTranscriptByBudget } from '../shared/token-budget'
import type { AnalysisTemplate, ExtractionResult, ExtensionSettings, GhlAnalysisInput, RuntimeMessage } from '../shared/types'
import './style.css'

const app = document.querySelector<HTMLElement>('#app')
let extraction: ExtractionResult = {
  status: 'unsupported-page',
  warnings: [],
  message: 'Open an Agent Log and click Analyze log.',
}
let settings: ExtensionSettings
let selectedTemplateId = ''
let draftInstruction = ''
let resultText = ''
let runtimeDetail = ''
let progress = 'Ready'
let tokenCount = 0
let running = false
let abortController: AbortController | undefined
let resultNode: HTMLPreElement | undefined
let statusNode: HTMLElement | undefined

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  Object.assign(node, props)
  for (const child of children) node.append(child)
  return node
}

function sourceLabel(source?: string): string {
  if (source === 'agent-logs') return 'Agent Logs'
  if (source === 'voice-ai') return 'Voice AI'
  if (source === 'conversation-ai') return 'Conversation AI'
  return 'Waiting'
}

function updateLive(): void {
  if (resultNode) resultNode.textContent = resultText || 'Analysis will appear here.'
  if (statusNode) {
    const details = [progress, runtimeDetail, tokenCount ? `${tokenCount} input tokens` : ''].filter(Boolean)
    statusNode.textContent = details.join(' / ')
  }
}

async function copyResult(format: 'markdown' | 'text' | 'json', input: GhlAnalysisInput, template: AnalysisTemplate): Promise<void> {
  if (!resultText) return
  let value = resultText
  if (format === 'text') value = resultText.replace(/[#*_>`]/g, '')
  if (format === 'json') {
    value = JSON.stringify({
      source: input.source,
      locationId: input.locationId,
      interactionId: input.interactionId,
      template: template.name,
      result: resultText,
    }, null, 2)
  }
  await navigator.clipboard.writeText(value)
  progress = 'Copied'
  updateLive()
}

async function analyze(input: GhlAnalysisInput, template: AnalysisTemplate): Promise<void> {
  if (running) return
  running = true
  resultText = ''
  progress = 'Loading local model'
  tokenCount = 0
  abortController = new AbortController()
  render()

  try {
    const runtime = await getLocalModelRuntime(settings.model, (event) => {
      progress = event.progress === undefined ? event.status : `${event.status} ${Math.round(event.progress)}%`
      updateLive()
    })
    runtimeDetail = `${settings.model === 'granite-350m' ? 'Granite 350M' : 'Qwen3.5 0.8B'} / ${runtime.backend.toUpperCase()}`
    const instruction = draftInstruction.trim() || template.instruction
    tokenCount = await runtime.countTokens(buildEvaluationPrompt(input, instruction))
    const chunks = await chunkTranscriptByBudget({ count: (text) => runtime.countTokens(text) }, input, instruction, settings.safeInputTokenBudget)

    const generatePass = async (passInput: GhlAnalysisInput, passInstruction: string, label: string): Promise<string> => {
      let streamed = ''
      resultText = label
      updateLive()
      const generated = await runtime.generate(passInput, passInstruction, {
        maxNewTokens: settings.maxNewTokens,
        signal: abortController?.signal,
        onProgress: (event) => {
          progress = event.status
          updateLive()
        },
        onToken: (token) => {
          streamed += token
          resultText = label + streamed
          updateLive()
        },
      })
      const finalText = generated.trim() || streamed.trim()
      resultText = finalText
      updateLive()
      return finalText
    }

    const partials: string[] = []
    for (let index = 0; index < chunks.length; index += 1) {
      const chunkInstruction = instruction
      const label = chunks.length > 1 ? `Analyzing section ${index + 1} of ${chunks.length}...\n\n` : ''
      partials.push(await generatePass(chunks[index], chunkInstruction, label))
    }

    if (chunks.length > 1) {
      const aggregateInput: GhlAnalysisInput = {
        ...input,
        transcript: [{ role: 'unknown', content: partials.join('\n\n---\n\n') }],
      }
      resultText = await generatePass(
        aggregateInput,
        instruction,
        'Combining section findings...\n\n',
      )
    } else {
      resultText = partials[0] ?? ''
    }

    if (!resultText.trim()) throw new Error('The model completed without returning text.')
    if (template.outputFormat === 'json') {
      const parsed = parseJsonOutput(resultText)
      const validated = parsed.ok ? validateSimpleSchema(parsed.value, template.schema) : parsed
      progress = validated.ok ? 'Complete' : `Complete, invalid JSON: ${validated.error}`
    } else {
      progress = 'Complete'
    }
    updateLive()
  } catch (error) {
    progress = error instanceof DOMException && error.name === 'AbortError'
      ? 'Stopped'
      : error instanceof Error ? error.message : 'Analysis failed'
  } finally {
    running = false
    abortController = undefined
    render()
  }
}

function renderError(): HTMLElement {
  return el('section', { className: 'empty-state' }, [
    el('span', { className: 'status-mark', textContent: '!' }),
    el('h2', { textContent: extraction.status.replaceAll('-', ' ') }),
    el('p', { textContent: extraction.message ?? 'Open a supported agent log.' }),
  ])
}

function renderInput(input: GhlAnalysisInput): HTMLElement {
  const enabled = settings.templates.filter((template) => template.enabled)
  const selected = enabled.find((template) => template.id === selectedTemplateId) ?? enabled[0]
  if (selected && selected.id !== selectedTemplateId) {
    selectedTemplateId = selected.id
    draftInstruction = selected.instruction
  }

  const select = el('select', { disabled: running || !selected })
  for (const template of enabled) {
    const option = el('option', { value: template.id, textContent: template.name })
    option.selected = template.id === selectedTemplateId
    select.append(option)
  }
  select.addEventListener('change', () => {
    selectedTemplateId = select.value
    draftInstruction = enabled.find((template) => template.id === select.value)?.instruction ?? ''
    render()
  })

  const instruction = el('textarea', {
    value: draftInstruction,
    placeholder: enabled.length ? 'Analysis request' : 'Enable a prompt from the extension popup.',
    disabled: running || !selected,
  })
  instruction.addEventListener('input', () => {
    draftInstruction = instruction.value
  })

  const run = el('button', { className: 'primary', textContent: running ? 'Analyzing...' : 'Analyze', disabled: running || !selected })
  run.addEventListener('click', () => {
    if (selected) void analyze(input, selected)
  })
  const stop = el('button', { className: 'secondary', textContent: 'Stop', disabled: !running })
  stop.addEventListener('click', () => abortController?.abort())

  const copyButtons = (['markdown', 'text', 'json'] as const).map((format) => {
    const button = el('button', { className: 'quiet', textContent: format === 'markdown' ? 'Copy MD' : `Copy ${format}`, disabled: !resultText })
    button.addEventListener('click', () => {
      if (selected) void copyResult(format, input, selected)
    })
    return button
  })
  const clear = el('button', { className: 'quiet', textContent: 'Clear', disabled: !resultText || running })
  clear.addEventListener('click', () => {
    resultText = ''
    progress = 'Ready'
    updateLive()
    render()
  })

  resultNode = el('pre', { textContent: resultText || 'Analysis will appear here.' })
  statusNode = el('p', { className: 'runtime-status' })
  updateLive()

  const warnings = extraction.warnings.length
    ? el('div', { className: 'warnings' }, extraction.warnings.map((warning) => el('p', { textContent: warning })))
    : undefined

  const cache = el('button', { className: 'link-button', textContent: 'Delete downloaded model', disabled: running })
  cache.addEventListener('click', () => {
    void deleteCachedModel().then(() => {
      runtimeDetail = ''
      progress = 'Downloaded model deleted'
      updateLive()
    })
  })

  return el('section', { className: 'analyzer' }, [
    el('div', { className: 'context' }, [
      el('strong', { textContent: sourceLabel(input.source) }),
      el('span', { textContent: input.agentName ?? 'Unknown agent' }),
      el('span', { textContent: `${input.transcript.length} turns` }),
    ]),
    ...(warnings ? [warnings] : []),
    el('div', { className: 'controls' }, [
      el('label', {}, ['Prompt', select]),
      el('label', {}, ['Request', instruction]),
      el('div', { className: 'run-actions' }, [run, stop]),
    ]),
    el('div', { className: 'result-head' }, [
      el('h2', { textContent: 'Result' }),
      el('div', { className: 'copy-actions' }, [...copyButtons, clear]),
    ]),
    resultNode,
    el('footer', {}, [statusNode, cache]),
  ])
}

function render(): void {
  if (!app || !settings) return
  resultNode = undefined
  statusNode = undefined
  const header = el('header', {}, [
    el('div', { className: 'brand-mark', textContent: 'G' }),
    el('div', {}, [el('h1', { textContent: 'Transcript Analyzer' }), el('p', { textContent: 'Runs in this browser' })]),
  ])
  const body = extraction.status === 'ok' && extraction.input ? renderInput(extraction.input) : renderError()
  app.replaceChildren(header, body)
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
  if (message.type !== 'ANALYSIS_INPUT_READY') return
  extraction = message.result
  resultText = ''
  tokenCount = 0
  progress = 'Ready'
  selectedTemplateId = ''
  draftInstruction = ''
  render()
})

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes.settings || running) return
  void loadSettings().then((loaded) => {
    settings = loaded
    runtimeDetail = ''
    render()
  })
})

Promise.all([
  loadSettings(),
  chrome.runtime.sendMessage({ type: 'GET_LATEST_ANALYSIS_INPUT' }) as Promise<ExtractionResult>,
]).then(([loaded, latest]) => {
  settings = loaded
  extraction = latest
  render()
}).catch(() => {
  if (app) app.textContent = 'Could not start the analyzer.'
})
