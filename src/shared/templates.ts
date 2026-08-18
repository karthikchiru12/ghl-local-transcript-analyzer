import type { AnalysisTemplate, ExtensionSettings } from './types'

export const BUILT_IN_TEMPLATES: AnalysisTemplate[] = [
  {
    id: 'summary',
    name: 'Conversation summary',
    outputFormat: 'markdown',
    enabled: true,
    instruction: 'Summarize the interaction. Include the customer goal, key facts, agent response quality, outcome, and recommended follow-up.',
  },
  {
    id: 'compliance',
    name: 'Agent instruction compliance',
    outputFormat: 'markdown',
    enabled: true,
    instruction: 'Evaluate whether the agent followed AGENT_SYSTEM_PROMPT. List compliant behavior, deviations, and evidence from TRANSCRIPT.',
  },
  {
    id: 'intent-outcome',
    name: 'Customer intent and outcome',
    outputFormat: 'markdown',
    enabled: true,
    instruction: 'Identify the customer intent, urgency, blockers, sentiment, and final outcome. Include confidence and supporting evidence.',
  },
  {
    id: 'missed-opportunities',
    name: 'Missed opportunities',
    outputFormat: 'markdown',
    enabled: true,
    instruction: 'Find missed opportunities to clarify needs, book an appointment, resolve objections, collect required details, or escalate.',
  },
  {
    id: 'tool-audit',
    name: 'Action and tool-use audit',
    outputFormat: 'markdown',
    enabled: true,
    instruction: 'Audit any actions, tools, or handoffs. Flag unsupported claims, missing confirmations, and risky automation behavior.',
  },
  {
    id: 'rubric-json',
    name: 'Custom structured rubric',
    outputFormat: 'json',
    enabled: false,
    instruction: 'Return JSON matching the schema. Score the interaction from 1 to 5 and include concise evidence for each category.',
    schema: {
      type: 'object',
      required: ['overallScore', 'findings', 'recommendedActions'],
      properties: {
        overallScore: { type: 'number' },
        findings: { type: 'array' },
        recommendedActions: { type: 'array' },
      },
    },
  },
]

export const DEFAULT_SETTINGS: ExtensionSettings = {
  redactSensitiveData: true,
  safeInputTokenBudget: 3072,
  maxNewTokens: 700,
  templates: BUILT_IN_TEMPLATES,
}
