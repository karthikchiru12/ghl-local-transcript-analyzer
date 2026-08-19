import type { GhlAnalysisInput } from './types'

export function escapePromptBoundaryText(value: string): string {
  return value.replace(/^# (Task Instructions|Conversation to analyze)$/gim, '## $1')
}

export function transcriptToText(input: GhlAnalysisInput): string {
  return input.transcript
    .map((turn) => {
      const timestamp = turn.timestamp ? ` ${turn.timestamp}` : ''
      return `[${turn.role}${timestamp}] ${escapePromptBoundaryText(turn.content)}`
    })
    .join('\n')
}

export function buildEvaluationPrompt(input: GhlAnalysisInput, analysisRequest: string): string {
  return `# Task Instructions
${analysisRequest.trim()}

# Conversation to analyze
${transcriptToText(input)}`.trim()
}
