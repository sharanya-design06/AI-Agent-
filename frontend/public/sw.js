self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open('maxi-shell-v1').then((cache) => cache.addAll(['./', './favicon.svg'])),
  )
  self.skipWaiting()
})
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && event.request.url.startsWith(self.location.origin)) {
          const copy = response.clone()
          caches.open('maxi-shell-v1').then((cache) => cache.put(event.request, copy))
        }
        return response
      })
      .catch(() =>
        caches.match(event.request).then((cached) => cached || caches.match('./')),
      ),
  )
})
self.addEventListener('push', (event) => {
  let data = { title: 'Maxi', body: 'You have a reminder' }
  try {
    data = event.data?.json() ?? data
  } catch {
    // Keep the generic payload if the push data is malformed.
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/favicon.svg',
      tag: 'maxi-reminder',
    }),
  )
})
