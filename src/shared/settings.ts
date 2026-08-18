import { DEFAULT_SETTINGS } from './templates'
import type { AnalysisTemplate, ExtensionSettings } from './types'

const SETTINGS_KEY = 'settings'

function chromeStorageGet<T>(key: string): Promise<T | undefined> {
  return chrome.storage.local.get(key).then((items) => items[key] as T | undefined)
}

function chromeStorageSet<T>(key: string, value: T): Promise<void> {
  return chrome.storage.local.set({ [key]: value })
}

function normalizeTemplates(saved: AnalysisTemplate[] | undefined): AnalysisTemplate[] {
  if (!saved) return DEFAULT_SETTINGS.templates.map((template) => ({ ...template }))
  return saved.map((template) => ({ ...template, enabled: template.enabled ?? true }))
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const saved = await chromeStorageGet<Partial<ExtensionSettings>>(SETTINGS_KEY)
  return {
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
