import { defineConfig } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

mkdirSync('.work', { recursive: true })
process.env.TMPDIR = resolve('.work')
const baseURL = 'http://127.0.0.1:4173/loomis-codex-astra/'
const chromium = {
  browserName: 'chromium' as const,
  // En CI se usa siempre el Chromium que acompaña a esta versión de Playwright.
  ...(!process.env.CI && existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
}
const launcher = resolve('.work/webkit/launch.sh')
const webkit = {
  browserName: 'webkit' as const,
  launchOptions: { executablePath: existsSync(launcher) ? launcher : undefined },
}
const touch = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const sameEverywhere = ['**/external.spec.ts', '**/export.spec.ts', '**/stores.spec.ts']

export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  expect: { timeout: 12000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm run preview -- --port 4173 --host 127.0.0.1 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'desktop', use: { ...chromium, viewport: { width: 1440, height: 900 } } },
    { name: 'movil', use: { ...chromium, ...touch, viewport: { width: 390, height: 844 } } },
    { name: 'ipad', use: { ...webkit, ...touch, viewport: { width: 1024, height: 768 } } },
    // Mismos motores en otras formas de pantalla. Los proveedores, las monedas y el
    // contenido de las capas no dependen del tamaño y ya se prueban arriba.
    {
      name: 'ipad-vertical',
      testIgnore: sameEverywhere,
      use: { ...webkit, ...touch, viewport: { width: 768, height: 1024 } },
    },
    {
      // iPhone con las barras de Safari visibles.
      name: 'movil-compacto',
      testIgnore: sameEverywhere,
      use: { ...chromium, ...touch, viewport: { width: 390, height: 664 } },
    },
  ],
})
