import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Política de seguridad de contenido. Todo sale del propio sitio, salvo las
// peticiones a proveedores de IA o al puente propio, que el usuario inicia.
const policy = {
  'default-src': "'none'",
  // MediaPipe compila WebAssembly. No necesita eval ni scripts en línea.
  'script-src': "'self' 'wasm-unsafe-eval'",
  'worker-src': "'self'",
  'style-src': "'self'",
  'font-src': "'self'",
  'img-src': "'self' blob:",
  // HTTP solo hacia este mismo equipo, para probar el puente en local.
  'connect-src': "'self' blob: https: http://localhost:* http://127.0.0.1:*",
  'manifest-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'none'",
}

/** Solo en la compilación: el servidor de desarrollo de Vite usa scripts en línea. */
function contentSecurityPolicy(): Plugin {
  const content = Object.entries(policy)
    .map((entry) => entry.join(' '))
    .join('; ')
  return {
    name: 'politica-de-contenido',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content },
        // Debe preceder a cualquier script o estilo para que también los cubra.
        injectTo: 'head-prepend',
      },
    ],
  }
}

export default defineConfig({
  // GitHub Pages publica en una subcarpeta. En la app de las tiendas los archivos se abren
  // desde la raíz, con rutas relativas: VITE_BASE=./ npm run build (docs/capacitor.md).
  base: process.env.VITE_BASE || '/loomis-codex-astra/',
  plugins: [react(), contentSecurityPolicy()],
  build: { target: 'es2022' },
  // MediaPipe carga su WebAssembly con importScripts, que solo existe en los workers
  // clásicos. Estos no admiten módulos, así que cada uno va en un único archivo.
  worker: { format: 'iife', rollupOptions: { output: { inlineDynamicImports: true } } },
  server: { host: '127.0.0.1' },
  test: { include: ['src/**/*.test.ts', 'worker/src/**/*.test.ts'] },
})
