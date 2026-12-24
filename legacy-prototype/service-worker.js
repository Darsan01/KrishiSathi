const CACHE='chiya-sathi-v2';
const ASSETS=['./','./index.html','./styles.css','./app.js','./manifest.json','./assets/tea-hero.svg','./assets/leaf-healthy.svg','./assets/leaf-disease.svg','./assets/farm.svg','./assets/soil.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
