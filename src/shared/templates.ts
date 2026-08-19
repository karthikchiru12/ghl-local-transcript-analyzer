import type { AnalysisTemplate, ExtensionSettings } from './types'

export const BUILT_IN_TEMPLATES: AnalysisTemplate[] = [
  {
    id: 'conversation-metrics-json',
    name: 'Conversation metrics JSON',
    outputFormat: 'json',
    enabled: true,
    instruction: `Return exactly one valid JSON object and no markdown or commentary.

Extract and evaluate only what is supported by the conversation. Use null when the conversation does not provide enough evidence. Scores are integers from 0 to 5, where 0 means not demonstrated and 5 means excellent.

Required JSON shape:
{
  "summary": "string",
  "customer_intent": "string or null",
  "outcome": "resolved | partially_resolved | unresolved | unknown",
  "customer_sentiment": "positive | neutral | negative | mixed | unknown",
  "metrics": {
    "clarity": 0,
    "helpfulness": 0,
    "resolution": 0,
    "customer_effort": 0
  },
  "issues": [
    {
      "category": "string",
      "evidence": "short exact or closely paraphrased evidence",
      "recommendation": "specific corrective action"
    }
  ],
  "next_actions": ["string"]
}`,
    schema: {
      type: 'object',
      required: ['summary', 'customer_intent', 'outcome', 'customer_sentiment', 'metrics', 'issues', 'next_actions'],
      properties: {
        summary: { type: 'string' },
        customer_intent: {},
        outcome: { type: 'string' },
        customer_sentiment: { type: 'string' },
        metrics: { type: 'object' },
        issues: { type: 'array' },
        next_actions: { type: 'array' },
      },
    },
  },
]

export const DEFAULT_SETTINGS: ExtensionSettings = {
  apiBaseUrl: 'https://services.leadconnectorhq.com',
  model: 'granite-350m',
  redactSensitiveData: true,
  safeInputTokenBudget: 3072,
  maxNewTokens: 700,
  templates: BUILT_IN_TEMPLATES,
}
