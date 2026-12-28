// The production HTML is self-contained. Never cache API responses or sign-in redirects.
const shell = 'meridian-shell-v1'
async function load() {
  const cache = await caches.open(shell)
  let response
  try {
    response = await fetch('/', { cache: 'no-store', credentials: 'same-origin' })
  } catch (error) {
    const saved = await cache.match('/')
    if (saved) return saved
    throw error
  }
  if (response.redirected || [401, 403].includes(response.status)) {
    await cache.delete('/')
  } else if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
    const html = await response.clone().text()
    if (
      html.includes('<title>Meridian · Terminale investimenti</title>') &&
      !html.includes('local-import" content=')
    ) {
      await cache.put('/', response.clone()).catch(() => {})
    } else {
      await cache.delete('/')
    }
  }
  return response
}
self.addEventListener('install', (event) => event.waitUntil(load()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Meridian', {
      body: 'Apri Intelligence per consultare gli aggiornamenti.',
      tag: 'meridian-intelligence',
      icon: '/icon-192.png',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const [window] = await self.clients.matchAll({ type: 'window' })
      if (!window) return self.clients.openWindow('/#intelligence')
      window.postMessage('open-intelligence')
      return window.focus()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.mode === 'navigate' &&
    event.request.method === 'GET' &&
    url.origin === self.location.origin &&
    ['/', '/index.html'].includes(url.pathname) &&
    !url.search
  ) {
    event.respondWith(load())
  }
})
