import { normalizeApiBaseUrl } from '../ghl/api-client'
import { makeTemplateId, loadSettings, saveSettings } from '../shared/settings'
import type { AnalysisOutputFormat, AnalysisTemplate, ExtensionSettings, LocalModel } from '../shared/types'
import './style.css'

const app = document.querySelector<HTMLElement>('#app')
let settings: ExtensionSettings
let editingId: string | undefined
let notice = ''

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

function setNotice(value: string): void {
  notice = value
  render()
  window.setTimeout(() => {
    if (notice === value) {
      notice = ''
      render()
    }
  }, 1600)
}

async function persistSettings(next: ExtensionSettings): Promise<void> {
  settings = next
  await saveSettings(settings)
  render()
}

async function persist(templates: AnalysisTemplate[]): Promise<void> {
  await persistSettings({ ...settings, templates })
}

function optionsPanel(): HTMLElement {
  const baseUrl = el('input', {
    value: settings.apiBaseUrl,
    placeholder: 'https://services.leadconnectorhq.com',
    inputMode: 'url',
    spellcheck: false,
  })
  const model = el('select', { ariaLabel: 'Local model' })
  const models: Array<{ value: LocalModel; label: string }> = [
    { value: 'granite-350m', label: 'Granite 4.0 350M' },
    { value: 'qwen-3.5-0.8b', label: 'Qwen3.5 0.8B' },
  ]
  for (const item of models) {
    const option = el('option', { value: item.value, textContent: item.label })
    option.selected = settings.model === item.value
    model.append(option)
  }

  const apply = el('button', { className: 'primary', textContent: 'Apply' })
  apply.addEventListener('click', () => {
    try {
      const next: ExtensionSettings = {
        ...settings,
        apiBaseUrl: normalizeApiBaseUrl(baseUrl.value),
        model: model.value as LocalModel,
      }
      void persistSettings(next).then(() => setNotice('Options saved'))
    } catch (error) {
      baseUrl.focus()
      setNotice(error instanceof Error ? error.message : 'Invalid base URL')
    }
  })

  return el('section', { className: 'options-panel' }, [
    el('h2', { textContent: 'Options' }),
    el('div', { className: 'option-fields' }, [
      el('label', {}, ['API base URL', baseUrl]),
      el('label', {}, ['Local model', model]),
      apply,
    ]),
  ])
}

function formatSelect(value: AnalysisOutputFormat): HTMLSelectElement {
  const select = el('select', { ariaLabel: 'Output format' })
  for (const format of ['markdown', 'text', 'json'] satisfies AnalysisOutputFormat[]) {
    const option = el('option', { value: format, textContent: format[0].toUpperCase() + format.slice(1) })
    option.selected = value === format
    select.append(option)
  }
  return select
}

function editor(template?: AnalysisTemplate): HTMLElement {
  const name = el('input', { value: template?.name ?? '', placeholder: 'Prompt name', maxLength: 80 })
  const instruction = el('textarea', {
    value: template?.instruction ?? '',
    placeholder: 'What should the analyzer look for?',
    spellcheck: true,
  })
  const format = formatSelect(template?.outputFormat ?? 'markdown')
  const save = el('button', { className: 'primary', textContent: template ? 'Save changes' : 'Add prompt' })
  save.addEventListener('click', () => {
    const prompt = instruction.value.trim()
    if (!prompt) {
      instruction.focus()
      setNotice('Prompt text is required')
      return
    }
    const next: AnalysisTemplate = {
      id: template?.id ?? makeTemplateId(),
      name: name.value.trim() || 'Untitled prompt',
      instruction: prompt,
      outputFormat: format.value as AnalysisOutputFormat,
      enabled: template?.enabled ?? true,
      schema: template?.schema,
    }
    const templates = template
      ? settings.templates.map((item) => item.id === template.id ? next : item)
      : [...settings.templates, next]
    editingId = undefined
    void persist(templates).then(() => setNotice(template ? 'Prompt updated' : 'Prompt added'))
  })

  const fields = el('div', { className: 'editor-fields' }, [
    el('label', {}, ['Name', name]),
    el('label', {}, ['Prompt', instruction]),
    el('div', { className: 'editor-footer' }, [el('label', {}, ['Output', format]), save]),
  ])
  if (!template) return el('section', { className: 'composer' }, [el('h2', { textContent: 'New prompt' }), fields])

  const cancel = el('button', { className: 'quiet', textContent: 'Cancel' })
  cancel.addEventListener('click', () => {
    editingId = undefined
    render()
  })
  fields.append(el('div', { className: 'editor-cancel' }, [cancel]))
  return el('div', { className: 'inline-editor' }, [fields])
}

function promptRow(template: AnalysisTemplate): HTMLElement {
  const enabled = el('input', { type: 'checkbox', ariaLabel: `Enable ${template.name}` })
  enabled.checked = template.enabled
  enabled.addEventListener('change', () => {
    void persist(settings.templates.map((item) => item.id === template.id ? { ...item, enabled: enabled.checked } : item))
  })

  const title = el('div', { className: 'prompt-title' }, [
    el('strong', { textContent: template.name }),
    el('span', { textContent: template.outputFormat }),
  ])
  const copy = el('button', { className: 'quiet', textContent: 'Copy' })
  copy.addEventListener('click', () => {
    void navigator.clipboard.writeText(template.instruction).then(() => setNotice('Prompt copied'))
  })
  const edit = el('button', { className: 'quiet', textContent: 'Edit' })
  edit.addEventListener('click', () => {
    editingId = editingId === template.id ? undefined : template.id
    render()
  })
  const remove = el('button', { className: 'danger', textContent: 'Delete' })
  remove.addEventListener('click', () => {
    editingId = undefined
    void persist(settings.templates.filter((item) => item.id !== template.id)).then(() => setNotice('Prompt deleted'))
  })

  const row = el('article', { className: template.enabled ? 'prompt-row' : 'prompt-row disabled' }, [
    el('div', { className: 'prompt-head' }, [
      el('label', { className: 'toggle', title: template.enabled ? 'Disable prompt' : 'Enable prompt' }, [enabled, el('span')]),
      title,
      el('div', { className: 'row-actions' }, [copy, edit, remove]),
    ]),
  ])
  if (editingId === template.id) row.append(editor(template))
  return row
}

function render(): void {
  if (!app || !settings) return
  const enabledCount = settings.templates.filter((template) => template.enabled).length
  const list = settings.templates.length
    ? el('section', { className: 'prompt-list' }, settings.templates.map(promptRow))
    : el('p', { className: 'empty', textContent: 'No saved prompts.' })

  app.replaceChildren(
    el('header', {}, [
      el('div', {}, [el('h1', { textContent: 'Transcript Analyzer' }), el('p', { textContent: `${enabledCount} prompt${enabledCount === 1 ? '' : 's'} enabled` })]),
      el('span', { className: notice ? 'notice visible' : 'notice', textContent: notice }),
    ]),
    optionsPanel(),
    editor(),
    list,
  )
}

loadSettings()
  .then((loaded) => {
    settings = loaded
    render()
  })
  .catch((error) => {
    if (app) app.textContent = error instanceof Error ? error.message : 'Could not load prompts.'
  })
