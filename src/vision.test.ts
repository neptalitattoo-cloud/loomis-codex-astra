import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import manifest from '../package.json'

const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')

// La app sirve copias manuales de estos archivos. Si se actualiza el paquete sin
// volver a copiarlos, el cargador y el WebAssembly dejarían de entenderse.
it.each([
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_nosimd_internal.js',
  'vision_wasm_nosimd_internal.wasm',
])('%s es idéntico al del paquete instalado', (file) => {
  expect(hash('public/vision/' + file)).toBe(hash('node_modules/@mediapipe/tasks-vision/wasm/' + file))
})

it('MediaPipe está fijado a una versión exacta', () => {
  expect(manifest.dependencies['@mediapipe/tasks-vision']).toMatch(/^\d+\.\d+\.\d+$/)
})
