import { DEFAULT_SETTINGS } from './templates'
import type { AnalysisTemplate, ExtensionSettings } from './types'

const SETTINGS_KEY = 'settings'
const LEGACY_TEMPLATE_IDS = new Set(['summary', 'compliance', 'intent-outcome', 'missed-opportunities', 'tool-audit', 'rubric-json'])

function chromeStorageGet<T>(key: string): Promise<T | undefined> {
  return chrome.storage.local.get(key).then((items) => items[key] as T | undefined)
}

function chromeStorageSet<T>(key: string, value: T): Promise<void> {
  return chrome.storage.local.set({ [key]: value })
}

function normalizeTemplates(saved: AnalysisTemplate[] | undefined): AnalysisTemplate[] {
  if (!saved) return DEFAULT_SETTINGS.templates.map((template) => ({ ...template }))
  const normalized = saved.map((template) => ({ ...template, enabled: template.enabled ?? true }))
  if (!normalized.some((template) => LEGACY_TEMPLATE_IDS.has(template.id))) return normalized
  const custom = normalized.filter((template) => !LEGACY_TEMPLATE_IDS.has(template.id) && template.id !== 'conversation-metrics-json')
  return [...DEFAULT_SETTINGS.templates.map((template) => ({ ...template })), ...custom]
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const saved = await chromeStorageGet<Partial<ExtensionSettings>>(SETTINGS_KEY)
  return {
    apiBaseUrl: saved?.apiBaseUrl ?? DEFAULT_SETTINGS.apiBaseUrl,
    model: saved?.model ?? DEFAULT_SETTINGS.model,
    redactSensitiveData: saved?.redactSensitiveData ?? DEFAULT_SETTINGS.redactSensitiveData,
    safeInputTokenBudget: saved?.safeInputTokenBudget ?? DEFAULT_SETTINGS.safeInputTokenBudget,
    maxNewTokens: saved?.maxNewTokens ?? DEFAULT_SETTINGS.maxNewTokens,
    templates: normalizeTemplates(saved?.templates),
  }
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await chromeStorageSet(SETTINGS_KEY, settings)
}

export function makeTemplateId(): string {
  return `template-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
