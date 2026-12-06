const scope = new URL(self.registration.scope);
const cachePrefix = 'pludux:' + encodeURIComponent(scope.href) + ':';
const cacheName = cachePrefix + '52946bc9cce28d30a84568786d58b7374126bfc0a4251de98361a7613a07c0bf';
const shell = scope.href;
const assets = new Map(Object.entries({"index.html":"sha256-IRAxDU07ARVnHk5VhOoqpTO0l2tSlzHGahx1/+MsF2I=","index.js":"sha256-688YJRCYr18y7SKdY3tB/dcObO/wYTmjlo3oIbnucOs=","index.wasm":"sha256-KVloTA44SPDp41xuklAyXk4p3IwHTUC+3QT7A8k/bxM=","manifest.webmanifest":"sha256-5O1ydztMmsDXHQE4fcfGX7GaDT0g3r6JmaiILc6vQ5Y=","icon-192.png":"sha256-N3pyEWhMD/Y4gas5z2CjEb/xQvPA3S0ez3MdEEgYxFc=","icon-512.png":"sha256-wKY41PUA1p5ypGgc29S3/1HLyey6AHQa7vRD+Q9KHkg=","icon-maskable-512.png":"sha256-wDBQvuAjSNKsRqOHvgs/YQicWbzRrnzwkRKwE/S5bmc="}).map(([path, integrity]) => [
  path === 'index.html' ? shell : new URL(path, scope).href, integrity
]));
const indexPage = new URL('index.html', scope).href;

function releaseRequest(url) {
  return new Request(url, {
    cache: 'reload',
    mode: 'same-origin',
    redirect: 'error',
    integrity: assets.get(url)
  });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      // addAll commits the verified responses together.
      await cache.addAll(Array.from(assets.keys(), releaseRequest));
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // The browser waits for the previous worker's clients to close.
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
  })());
});

async function serveReleaseAsset(url) {
  const cached = await caches.match(url, { cacheName });
  if (cached) {
    return cached;
  }

  // Recover an evicted asset only if the server still delivers this release.
  const response = await fetch(releaseRequest(url));
  if (response.ok) {
    try {
      const cache = await caches.open(cacheName);
      await cache.put(url, response.clone());
    } catch (error) {
      console.warn('Could not restore Pludux offline cache', error);
    }
  }
  return response;
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') {
    return;
  }

  const url = new URL(event.request.url);
  if (event.request.mode === 'navigate') {
    url.search = '';
    if (url.href === shell || url.href === indexPage) {
      event.respondWith(serveReleaseAsset(shell).catch(() => new Response(
        'Pludux could not load this release. Reconnect, then close and reopen the app tabs.',
        { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
      )));
      return;
    }
  }

  if (assets.has(url.href)) {
    event.respondWith(serveReleaseAsset(url.href));
  }
});

self.addEventListener('message', event => {
  if (event.data !== 'pludux:offline-status' || !event.ports[0]) {
    return;
  }
  event.waitUntil((async () => {
    const responses = await Promise.all(Array.from(assets.keys(), url =>
      caches.match(url, { cacheName })
    ));
    event.ports[0].postMessage(responses.every(Boolean));
  })());
});
