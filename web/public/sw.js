// Small hand-written service worker: makes the site installable and keeps pages,
// recipes and photos that were already opened readable without a connection.
const VERSION = 'v1'
const SHELL = `cookbook-shell-${VERSION}`
const STATIC = `cookbook-static-${VERSION}`
const DATA = `cookbook-data-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.add(new Request('/', { cache: 'reload' })))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cookbook-') && !k.endsWith(`-${VERSION}`)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const put = (cacheName, request, response) => {
  if (response && response.ok && response.type === 'basic') {
    const copy = response.clone()
    caches.open(cacheName).then((cache) => cache.put(request, copy)).catch(() => {})
  }
  return response
}

const networkFirst = (cacheName, request, fallbackUrl) =>
  fetch(request)
    .then((response) => put(cacheName, request, response))
    .catch(async () => {
      const cached = (await caches.match(request)) || (fallbackUrl && (await caches.match(fallbackUrl)))
      if (cached) return cached
      throw new Error('offline')
    })

const cacheFirst = async (cacheName, request) => (await caches.match(request)) || put(cacheName, request, await fetch(request))

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(SHELL, request, '/'))
    return
  }
  // File names under /assets and /photos contain a content hash: safe to keep for good.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/photos/')) {
    event.respondWith(cacheFirst(STATIC, request))
    return
  }
  if (url.pathname.startsWith('/api/')) {
    // Signed-in requests can include drafts: always fresh, never stored.
    if (request.headers.has('Authorization')) return
    event.respondWith(networkFirst(DATA, request))
    return
  }
  event.respondWith(networkFirst(STATIC, request))
})
