type Native = { Capacitor?: { isNativePlatform?: () => boolean } }

/** App de las tiendas, empaquetada con Capacitor. */
export function isNativeApp(scope: object = globalThis) {
  const { Capacitor } = scope as Native
  return !!Capacitor?.isNativePlatform?.() || globalThis.location?.protocol === 'capacitor:'
}

export type OfflineStatus = 'ready' | 'updated' | 'failed'

/**
 * Prepara la copia sin conexión de la versión web. En la app nativa los archivos ya
 * van en el paquete, y WKWebView no admite service workers con el esquema de Capacitor.
 */
export function registerOffline(notify: (status: OfflineStatus) => void) {
  if (!import.meta.env.PROD || isNativeApp() || !('serviceWorker' in navigator)) return
  const { serviceWorker } = navigator
  serviceWorker
    .register(import.meta.env.BASE_URL + 'sw.js')
    .then((registration) => {
      const watch = () => {
        const worker = registration.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'redundant' && !registration.active) notify('failed')
          if (worker.state === 'installed' && serviceWorker.controller) notify('updated')
        })
      }
      watch()
      registration.addEventListener('updatefound', watch)
      return serviceWorker.ready
    })
    .then(() => notify('ready'))
    .catch(() => notify('failed'))
}
