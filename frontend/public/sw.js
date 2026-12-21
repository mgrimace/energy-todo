// Service worker: lets the app open offline and keeps it current. No libraries.
//
//   the page          network first (3 s), then the last good copy. The hashed files it links are cached with it
//                     and the ones it no longer links are dropped, so a deploy shows up on the next open.
//   /api/todos        network first with no timeout: the cached list is only for when the network fails, so a
//                     slow connection waits instead of showing a stale list that would hide changes made on
//                     your other devices. Offline, the last list still shows.
//   other /api/       straight to the network, untouched. That includes the live /api/events stream.
//   everything else   /assets/ (hashed, never changes) cache first; icons and the like show the cached copy
//                     while a fresh one is fetched.
//
// The build stamps BUILD below with a hash of this build's files, so sw.js changes on every deploy and browsers
// install the new worker, which skips waiting and takes over open pages.
const BUILD = '__BUILD__'
const SHELL = 'app-shell'
const API = 'api-todos'
const SHELL_TIMEOUT_MS = 3000

const assetUrls = html => [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])

async function storeShell(response) {
  const cache = await caches.open(SHELL)
  const urls = assetUrls(await response.clone().text())
  await cache.put('/', response)
  for (const url of urls) if (!(await cache.match(url))) await cache.add(url)
  for (const key of await cache.keys()) {
    const { pathname } = new URL(key.url)
    if (pathname.startsWith('/assets/') && !urls.includes(pathname)) await cache.delete(key)
  }
}

// Network first: the cached copy is used when the network fails, or, with a timeout, when it is too slow.
async function networkFirst(event, cacheName, { key = event.request, timeoutMs = 0 } = {}) {
  const cache = await caches.open(cacheName)
  const network = fetch(event.request).then(response => {
    if (response.ok) event.waitUntil(cacheName === SHELL ? storeShell(response.clone()) : cache.put(key, response.clone()))
    return response
  })
  try {
    return await (timeoutMs ? Promise.race([network, new Promise((_, reject) => setTimeout(reject, timeoutMs))]) : network)
  } catch {
    return (await cache.match(key)) || network
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) cache.put(request, response.clone())
  return response
}

async function showCachedWhileRefreshing(event) {
  const cache = await caches.open(SHELL)
  const cached = await cache.match(event.request)
  const refresh = fetch(event.request).then(response => {
    if (response.ok) event.waitUntil(cache.put(event.request, response.clone()))
    return response
  })
  return cached || refresh
}

self.addEventListener('install', event => {
  event.waitUntil(
    fetch('/', { cache: 'reload' }).then(storeShell).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(name => name !== SHELL && name !== API).map(name => caches.delete(name))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') return event.respondWith(networkFirst(event, SHELL, { key: '/', timeoutMs: SHELL_TIMEOUT_MS }))
  if (url.pathname.startsWith('/api/todos')) return event.respondWith(networkFirst(event, API))
  if (url.pathname.startsWith('/api/')) return
  if (url.pathname.startsWith('/assets/')) return event.respondWith(cacheFirst(request))
  event.respondWith(showCachedWhileRefreshing(event))
})
