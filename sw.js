// Retire the previous Human OS worker at the site root. The app now owns /humanos/.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const oldPrefix = 'human-os|' + self.registration.scope + '|';
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(oldPrefix)).map(key => caches.delete(key)));
    } finally {
      await self.registration.unregister();
    }
  })());
});
