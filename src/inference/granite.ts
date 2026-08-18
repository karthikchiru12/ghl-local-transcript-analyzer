import { AutoTokenizer, TextStreamer, env, pipeline } from '@huggingface/transformers'
import type { GhlAnalysisInput } from '../shared/types'
import { buildEvaluationPrompt } from '../shared/prompt'

const MODEL_ID = 'onnx-community/granite-4.0-350m-ONNX-web'
const CACHE_NAME_PARTS = ['transformers', 'huggingface']

type Backend = 'webgpu' | 'wasm'
type ProgressEvent = { status: string; file?: string; progress?: number; loaded?: number; total?: number }
type ProgressCallback = (event: ProgressEvent) => void
type TextGenerationPipeline = (input: string, options: Record<string, unknown>) => Promise<unknown>
type Tokenizer = (text: string) => Promise<{ input_ids?: unknown }>

type TokenizerForStreamer = ConstructorParameters<typeof TextStreamer>[0]

export interface GenerationOptions {
  maxNewTokens: number
  onToken(token: string): void
  onProgress(event: { status: string; file?: string; progress?: number }): void
  signal?: AbortSignal
}

export interface GraniteRuntime {
  backend: Backend
  countTokens(text: string): Promise<number>
  generate(input: GhlAnalysisInput, instruction: string, options: GenerationOptions): Promise<string>
}

let runtimePromise: Promise<GraniteRuntime> | undefined

type NavigatorWithWebGpu = Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } }

async function canUseWebGpu(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false
  const gpu = (navigator as NavigatorWithWebGpu).gpu
  if (!gpu) return false
  try {
    return Boolean(await gpu.requestAdapter())
  } catch {
    return false
  }
}

function configureTransformers(): void {
  env.allowRemoteModels = true
  env.allowLocalModels = false
  env.useBrowserCache = true
  const wasm = env.backends.onnx.wasm
  if (!wasm) throw new Error('Transformers.js ONNX WASM backend is unavailable.')
  wasm.numThreads = 1
  wasm.wasmPaths = {
    mjs: chrome.runtime.getURL('assets/ort/ort-wasm-simd-threaded.jsep.mjs'),
    wasm: chrome.runtime.getURL('assets/ort/ort-wasm-simd-threaded.jsep.wasm'),
  }
}

async function createPipeline(backend: Backend, onProgress: ProgressCallback): Promise<TextGenerationPipeline> {
  const created: unknown = await pipeline('text-generation', MODEL_ID, {
    device: backend === 'webgpu' ? 'webgpu' : 'wasm',
    dtype: 'q4',
    progress_callback: onProgress,
  })
  return created as TextGenerationPipeline
}

async function createTokenizer(onProgress: ProgressCallback): Promise<{ count: Tokenizer; streamerTokenizer: TokenizerForStreamer }> {
  const tokenizer: unknown = await AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback: onProgress })
  return { count: tokenizer as Tokenizer, streamerTokenizer: tokenizer as TokenizerForStreamer }
}

async function createRuntime(onProgress: ProgressCallback): Promise<GraniteRuntime> {
  configureTransformers()
  const backends: Backend[] = await canUseWebGpu() ? ['webgpu', 'wasm'] : ['wasm']
  let lastError: unknown

  for (const backend of backends) {
    try {
      const generator = await createPipeline(backend, onProgress)
      const tokenizer = await createTokenizer(onProgress)
      return {
        backend,
        async countTokens(text: string): Promise<number> {
          const encoded = await tokenizer.count(text)
          return Array.isArray(encoded.input_ids) ? encoded.input_ids.length : Math.ceil(text.length / 4)
        },
        async generate(input, instruction, options): Promise<string> {
          const prompt = buildEvaluationPrompt(input, instruction)
          let resultText = ''
          const streamer = new TextStreamer(tokenizer.streamerTokenizer, {
            skip_prompt: true,
            callback_function: (text: string) => {
              if (options.signal?.aborted) throw new Error('Generation cancelled.')
              resultText += text
              options.onToken(text)
            },
          })
          const output = await generator(prompt, {
            max_new_tokens: options.maxNewTokens,
            do_sample: false,
            temperature: 0,
            streamer,
          })
          if (resultText.trim()) return resultText
          const first = Array.isArray(output) ? output[0] : output
          const generatedText = typeof first === 'object' && first !== null && 'generated_text' in first
            ? String((first as { generated_text: unknown }).generated_text)
            : String(output ?? '')
          return generatedText.startsWith(prompt) ? generatedText.slice(prompt.length).trim() : generatedText.trim()
        },
      }
    } catch (error) {
      lastError = error
      onProgress({ status: `Backend ${backend} failed` })
    }
  }

  throw lastError instanceof Error ? lastError : new Error('WASM initialization failed.')
}

export function getGraniteRuntime(onProgress: ProgressCallback): Promise<GraniteRuntime> {
  if (!runtimePromise) {
    runtimePromise = createRuntime(onProgress).catch((error: unknown) => {
      runtimePromise = undefined
      throw error
    })
  }
  return runtimePromise
}

export function resetGraniteRuntime(): void {
  runtimePromise = undefined
}

export async function deleteCachedModel(): Promise<void> {
  resetGraniteRuntime()
  const names = await caches.keys()
  await Promise.all(names.filter((name) => CACHE_NAME_PARTS.some((part) => name.toLowerCase().includes(part))).map((name) => caches.delete(name)))
}
