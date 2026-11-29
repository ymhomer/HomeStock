import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

const directory = new URL('../dist/', import.meta.url);
const output = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
  .map((entry) => relative(fileURLToPath(directory), join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  .sort();
const hash = createHash('sha256');
for (const path of output) hash.update(path).update(await readFile(new URL(path, directory)));
const version = hash.digest('hex').slice(0, 16);

await writeFile(new URL('sw.js', directory), `
const scope = self.registration.scope;
const prefix = 'homestock-shell:' + scope + ':';
const cacheName = prefix + '${version}';
const files = ${JSON.stringify(output)};
const assets = new Set(files.map((path) => new URL(path, scope).href));
const shell = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll([...assets].map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(prefix) && key !== cacheName)
      .map((key) => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(scope)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(shell)) ?? fetch(event.request)));
  } else if (assets.has(event.request.url)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(event.request.url, { ignoreVary: true })) ?? fetch(event.request)));
  }
});
`);
