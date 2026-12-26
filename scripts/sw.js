const root = self.registration.scope
const prefix = `loomis:${root}:`

// MediaPipe trae dos variantes de 11 MB y cada navegador solo usa una. Este módulo
// mínimo es el mismo que emplea la biblioteca para elegir.
const simd = WebAssembly.validate(
  new Uint8Array([
    0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
    253, 98, 11,
  ]),
)
const unused = simd ? 'vision_wasm_nosimd_internal' : 'vision_wasm_internal'
const locate = (files) => files.map((path) => new URL(path, root).href)

const caching = {
  app: { name: prefix + 'app:__APP__', urls: locate(/* ARCHIVOS */ []) },
  vision: {
    name: prefix + 'vision:__VISION__',
    urls: locate(/* VISION */ []).filter((url) => !url.includes(unused)),
  },
}
const cacheOf = new Map(Object.values(caching).flatMap(({ name, urls }) => urls.map((u) => [u, name])))

// Cada caché se completa de forma atómica. Si falla una descarga, se conserva la
// versión anterior. La nueva espera a que se cierren las pestañas que aún la usan.
async function complete({ name, urls }) {
  const cache = await caches.open(name)
  const stored = new Set((await cache.keys()).map(({ url }) => url))
  // «no-cache» valida cada archivo con el servidor y aprovecha lo que el
  // navegador acabe de descargar, como el modelo de la primera foto.
  const missing = urls.filter((url) => !stored.has(url))
  await cache.addAll(missing.map((url) => new Request(url, { cache: 'no-cache' })))
}

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.all(Object.values(caching).map(complete)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const current = Object.values(caching).map(({ name }) => name)
      const previous = (await caches.keys()).filter(
        (key) => key.startsWith(prefix) && !current.includes(key),
      )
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
  if (request.mode === 'navigate' && !cacheOf.has(url.href)) {
    url.href = new URL('index.html', root).href
  }
  const name = cacheOf.get(url.href)
  if (!name) return

  event.respondWith(
    (async () => {
      const cache = await caches.open(name)
      // El servidor puede enviar Vary: Origin para los módulos de JavaScript.
      // Solo se ignora en estos recursos estáticos del propio despliegue.
      return (await cache.match(url.href, { ignoreVary: true })) ?? fetch(request)
    })(),
  )
})
