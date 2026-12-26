const root = self.registration.scope
const prefix = `loomis:${root}:`
const version = prefix + '__VERSION__'
const files = /* ARCHIVOS */ []
const assets = new Set(files.map((path) => new URL(path, root).href))

// La instalación es atómica. Si falla una descarga, se conserva la versión
// anterior. La nueva espera a que se cierren las pestañas que aún la usan.
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      await cache.addAll([...assets].map((url) => new Request(url, { cache: 'reload' })))
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const previous = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== version)
      await Promise.all(previous.map((key) => caches.delete(key)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(root)) return

  const url = new URL(request.url)
  url.search = ''
  if (request.mode === 'navigate' && !assets.has(url.href)) {
    url.href = new URL('index.html', root).href
  }
  if (!assets.has(url.href)) return

  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      // El servidor puede enviar Vary: Origin para los módulos de JavaScript.
      // Solo se ignora en estos recursos estáticos del propio despliegue.
      return (await cache.match(url.href, { ignoreVary: true })) ?? fetch(request)
    })(),
  )
})
