import { AutoTokenizer, TextStreamer, env, pipeline } from '@huggingface/transformers'
import type { GhlAnalysisInput, LocalModel } from '../shared/types'
import { extractGeneratedText } from '../shared/generation-output'
import { buildEvaluationPrompt } from '../shared/prompt'

const MODEL_IDS: Record<LocalModel, string> = {
  'granite-350m': 'onnx-community/granite-4.0-350m-ONNX-web',
  'qwen-3.5-0.8b': 'onnx-community/Qwen3.5-0.8B-Text-ONNX',
}
const CACHE_NAME_PARTS = ['transformers', 'huggingface']

type Backend = 'webgpu' | 'wasm'
type ProgressEvent = { status: string; file?: string; progress?: number; loaded?: number; total?: number }
type ProgressCallback = (event: ProgressEvent) => void
type TextGenerationPipeline = ((input: string, options: Record<string, unknown>) => Promise<unknown>) & { dispose?: () => Promise<void> }
type Tokenizer = (text: string) => Promise<{ input_ids?: unknown }>
type TokenizerForStreamer = ConstructorParameters<typeof TextStreamer>[0]

export interface GenerationOptions {
  maxNewTokens: number
  onToken(token: string): void
  onProgress(event: { status: string; file?: string; progress?: number }): void
  signal?: AbortSignal
}

export interface LocalModelRuntime {
  model: LocalModel
  backend: Backend
  countTokens(text: string): Promise<number>
  generate(input: GhlAnalysisInput, instruction: string, options: GenerationOptions): Promise<string>
  dispose(): Promise<void>
}

let runtimeState: { model: LocalModel; promise: Promise<LocalModelRuntime> } | undefined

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

function configureTransformers(backend: Backend): void {
  env.allowRemoteModels = true
  env.allowLocalModels = false
  env.useBrowserCache = true
  const wasm = env.backends.onnx.wasm
  if (!wasm) throw new Error('Transformers.js ONNX WASM backend is unavailable.')
  wasm.numThreads = 1
  const variant = backend === 'webgpu' ? 'jsep' : 'asyncify'
  wasm.wasmPaths = {
    mjs: chrome.runtime.getURL(`assets/ort/ort-wasm-simd-threaded.${variant}.mjs`),
    wasm: chrome.runtime.getURL(`assets/ort/ort-wasm-simd-threaded.${variant}.wasm`),
  }
}

async function createPipeline(model: LocalModel, backend: Backend, onProgress: ProgressCallback): Promise<TextGenerationPipeline> {
  const created: unknown = await pipeline('text-generation', MODEL_IDS[model], {
    device: backend === 'webgpu' ? 'webgpu' : 'wasm',
    dtype: 'q4',
    progress_callback: onProgress,
  })
  return created as TextGenerationPipeline
}

async function createTokenizer(model: LocalModel, onProgress: ProgressCallback): Promise<{ count: Tokenizer; streamerTokenizer: TokenizerForStreamer }> {
  const tokenizer: unknown = await AutoTokenizer.from_pretrained(MODEL_IDS[model], { progress_callback: onProgress })
  return { count: tokenizer as Tokenizer, streamerTokenizer: tokenizer as TokenizerForStreamer }
}

function tokenLength(inputIds: unknown, fallbackText: string): number {
  if (Array.isArray(inputIds)) return inputIds.length
  if (typeof inputIds === 'object' && inputIds !== null) {
    const value = inputIds as { size?: unknown; dims?: unknown; data?: unknown }
    if (typeof value.size === 'number') return value.size
    if (Array.isArray(value.dims) && typeof value.dims.at(-1) === 'number') return value.dims.at(-1) as number
    if (ArrayBuffer.isView(value.data) && 'length' in value.data && typeof value.data.length === 'number') return value.data.length
  }
  return Math.ceil(fallbackText.length / 4)
}

async function createRuntime(model: LocalModel, onProgress: ProgressCallback): Promise<LocalModelRuntime> {
  const backends: Backend[] = await canUseWebGpu() ? ['webgpu', 'wasm'] : ['wasm']
  let lastError: unknown

  for (const backend of backends) {
    try {
      configureTransformers(backend)
      const generator = await createPipeline(model, backend, onProgress)
      const tokenizer = await createTokenizer(model, onProgress)
      return {
        model,
        backend,
        async countTokens(text: string): Promise<number> {
          const encoded = await tokenizer.count(text)
          return tokenLength(encoded.input_ids, text)
        },
        async generate(input, instruction, options): Promise<string> {
          const prompt = buildEvaluationPrompt(input, instruction)
          let streamedText = ''
          const streamer = new TextStreamer(tokenizer.streamerTokenizer, {
            skip_prompt: true,
            callback_function: (text: string) => {
              if (options.signal?.aborted) return
              streamedText += text
              options.onToken(text)
            },
          })
          options.onProgress({ status: 'Generating' })
          const output = await generator(prompt, {
            max_new_tokens: options.maxNewTokens,
            do_sample: false,
            streamer,
          })
          if (options.signal?.aborted) throw new DOMException('Generation cancelled.', 'AbortError')
          return streamedText.trim() || extractGeneratedText(output, prompt)
        },
        async dispose(): Promise<void> {
          await generator.dispose?.()
        },
      }
    } catch (error) {
      lastError = error
      onProgress({ status: `Backend ${backend} failed` })
    }
  }

  throw lastError instanceof Error ? lastError : new Error('No local inference backend was available.')
}

export function getLocalModelRuntime(model: LocalModel, onProgress: ProgressCallback): Promise<LocalModelRuntime> {
  if (!runtimeState || runtimeState.model !== model) {
    const previous = runtimeState
    runtimeState = {
      model,
      promise: createRuntime(model, onProgress).catch((error: unknown) => {
        if (runtimeState?.model === model) runtimeState = undefined
        throw error
      }),
    }
    if (previous) void previous.promise.then((runtime) => runtime.dispose()).catch(() => undefined)
  }
  return runtimeState.promise
}

export function resetLocalModelRuntime(): void {
  const current = runtimeState
  runtimeState = undefined
  if (current) void current.promise.then((runtime) => runtime.dispose()).catch(() => undefined)
}

export async function deleteCachedModel(): Promise<void> {
  resetLocalModelRuntime()
  const names = await caches.keys()
  await Promise.all(names.filter((name) => CACHE_NAME_PARTS.some((part) => name.toLowerCase().includes(part))).map((name) => caches.delete(name)))
}
