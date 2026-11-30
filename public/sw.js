// Crafty Tube service worker: makes the app installable and quick to open.
const VERSION = 'crafty-v1'
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/apple-touch-icon.png', '/fallback.json']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'crafty-thumbs').map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

const networkFirst = async (req) => {
  const cache = await caches.open(VERSION)
  try {
    const res = await fetch(req)
    if (res.ok) cache.put(req, res.clone())
    return res
  } catch {
    return (await cache.match(req)) || (req.mode === 'navigate' ? cache.match('/') : Response.error())
  }
}

const cacheFirst = async (req, name = VERSION) => {
  const cache = await caches.open(name)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin === location.origin) {
    if (req.mode === 'navigate' || url.pathname.startsWith('/api/')) return e.respondWith(networkFirst(req))
    if (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest|json)$/.test(url.pathname)) return e.respondWith(cacheFirst(req))
    return
  }
  if (url.hostname === 'i.ytimg.com') return e.respondWith(cacheFirst(req, 'crafty-thumbs'))
  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) return e.respondWith(cacheFirst(req))
})
