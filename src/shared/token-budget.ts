import type { GhlAnalysisInput, TranscriptTurn } from './types'
import { buildEvaluationPrompt } from './prompt'

export interface TokenCounter {
  count(text: string): Promise<number> | number
}

export const APPROX_TOKEN_COUNTER: TokenCounter = {
  count(text: string): number {
    return Math.ceil(text.trim().length / 4)
  },
}

export async function countPromptTokens(counter: TokenCounter, input: GhlAnalysisInput, instruction: string): Promise<number> {
  return Number(await counter.count(buildEvaluationPrompt(input, instruction)))
}

export async function chunkTranscriptByBudget(
  counter: TokenCounter,
  input: GhlAnalysisInput,
  instruction: string,
  budget: number,
): Promise<GhlAnalysisInput[]> {
  const full = await countPromptTokens(counter, input, instruction)
  if (full <= budget) return [input]

  const chunks: GhlAnalysisInput[] = []
  let current: TranscriptTurn[] = []

  for (const turn of input.transcript) {
    const candidate = [...current, turn]
    const candidateInput = { ...input, transcript: candidate }
    const count = await countPromptTokens(counter, candidateInput, instruction)
    if (count > budget && current.length > 0) {
      chunks.push({ ...input, interactionId: `${input.interactionId}:chunk-${chunks.length + 1}`, transcript: current })
      current = [turn]
    } else {
      current = candidate
    }
  }

  if (current.length > 0) chunks.push({ ...input, interactionId: `${input.interactionId}:chunk-${chunks.length + 1}`, transcript: current })
  return chunks
}
