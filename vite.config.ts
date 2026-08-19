import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const ORT_DIST = resolve(__dirname, 'node_modules/onnxruntime-web/dist')
const ORT_ASSETS = [
  ['ort-wasm-simd-threaded.jsep.mjs', ORT_DIST],
  ['ort-wasm-simd-threaded.jsep.wasm', ORT_DIST],
  ['ort-wasm-simd-threaded.asyncify.mjs', ORT_DIST],
] as const

export default defineConfig({
  publicDir: 'public',
  plugins: [
    {
      name: 'bundle-onnx-runtime-loader',
      generateBundle() {
        for (const [name, directory] of ORT_ASSETS) {
          this.emitFile({
            type: 'asset',
            fileName: `assets/ort/${name}`,
            source: readFileSync(resolve(directory, name)),
          })
        }
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      input: {
        sidepanel: resolve(__dirname, 'src/sidepanel/index.html'),
        popup: resolve(__dirname, 'src/popup/index.html'),
        content: resolve(__dirname, 'src/content/index.ts'),
        'page-observer': resolve(__dirname, 'src/page-observer/index.ts'),
        background: resolve(__dirname, 'src/background/index.ts'),
      },
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: (assetInfo) => assetInfo.name?.endsWith('.wasm')
          ? 'assets/ort/[name][extname]'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
})
