import { makeTemplateId, loadSettings, saveSettings } from '../shared/settings'
import type { AnalysisOutputFormat, AnalysisTemplate, ExtensionSettings } from '../shared/types'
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

async function persist(templates: AnalysisTemplate[]): Promise<void> {
  settings = { ...settings, templates }
  await saveSettings(settings)
  render()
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
      el('div', {}, [el('h1', { textContent: 'Analysis prompts' }), el('p', { textContent: `${enabledCount} enabled` })]),
      el('span', { className: notice ? 'notice visible' : 'notice', textContent: notice }),
    ]),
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
