const version = "1e2fbb2e77407ddb403e8b3f5f7c1bccdc25df973a664ac3abcffad32ca51748"
const shell = [["/index.html","77f88209dea00376606d67add91756a99fa6442bdfb2cae80164537b633faa16"],["/practice.webmanifest","842ede5ab5600525ffb3e6ea2ddba8e6f88c34c42aa58bca59f1a254728f2450"],["/icon-180.png","336b176dd9eb2b6ea4ef9cbc925eda0e630ad78ceb915f8cbba9c51f07e8fc9c"],["/icon-192.png","61ac73c1c06c8da7e55c77532dfa56f4447340491aca969116935f06fc7cb5a2"],["/icon-512.png","8e5e4b7ff78fab0c88a4ab8191b6c14069b36e446a5fe143ec56cdbac41570ed"],["/assets/index-Ba_WVgIW.css","b64fe3327a4d0c91d3d3f6cfa85d8d0e3a4ef5fec87371d019b02a93ed02c85f"],["/assets/index-oL42bCZB.js","0cfee06320a8ab7d3701d6652081c9bbdea1d31d83fb1c060fa85491d7fb0716"]]
// offline-build supplies shell and version. Dedicated root scope only.
const prefix = 'workout-practice-'
const name = prefix + version

async function verified([path, expected]) {
  const response = await fetch(path, { cache: 'no-store', redirect: 'error' })
  if (response.status !== 200) throw Error(path)
  const bytes = await response.clone().arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') !== expected) {
    throw Error('Incomplete release ' + path)
  }
  return response
}

async function install() {
  const responses = await Promise.all(shell.map(verified))
  const cache = await caches.open(name)
  for (const [i, response] of responses.entries()) await cache.put(shell[i][0], response)
}

const cached = path => caches.match(path, { cacheName: name, ignoreVary: true })

// Even if storage refuses the refill, a matching response can open the log online.
async function serve(entry) {
  const [path] = entry
  const hit = await cached(path).catch(() => undefined)
  if (hit) return hit
  const response = await verified(entry)
  try {
    const cache = await caches.open(name)
    await cache.put(path, response.clone())
  } catch { /* The readiness probe checks what actually persisted. */ }
  return response
}

async function stored() {
  await Promise.all(shell.map(serve))
  const entries = await Promise.all(shell.map(([path]) => cached(path)))
  return entries.every(Boolean)
}

async function cleanup() {
  const keys = await caches.keys()
  // Snapshot first. A later install cannot add new names to this deletion list.
  if (self.registration.installing || self.registration.waiting) return
  await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== name)
    .map(key => caches.delete(key)))
}

self.addEventListener('install', event => event.waitUntil(install()))
// Leave activation to the browser once old clients close. Never reload a tab.
self.addEventListener('activate', event => event.waitUntil(cleanup().catch(() => {})))
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  const entry = shell.find(([file]) => file === path)
  if (entry) event.respondWith(serve(entry))
})
// Keep this last so a truncated worker cannot acknowledge offline readiness.
self.addEventListener('message', event => {
  if (event.data === 'stored?') event.waitUntil(stored().catch(() => false)
    .then(ok => event.ports[0]?.postMessage(ok)))
})
