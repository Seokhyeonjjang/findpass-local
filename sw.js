const CACHE='findpass-local-static-v1';
const assets=['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./icon192.png','./icon512.png'];
const urls=new Set(assets.map(x=>new URL(x,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(assets))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('findpass-local-static-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim()
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const url=new URL(e.request.url);url.search='';url.hash='';
 if(urls.has(url.href))e.respondWith(caches.open(CACHE).then(async c=>(await c.match(url.href))||fetch(url.href)))
});
