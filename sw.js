const CACHE='findpass-local-static-v2';
const assets=['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./icon192.png','./icon512.png'];
const urls=new Set(assets.map(x=>new URL(x,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const fresh=await caches.open(CACHE);
 await fresh.addAll(assets.map(a=>new Request(a,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('findpass-local-static-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim()
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const url=new URL(e.request.url);url.search='';url.hash='';
 if(urls.has(url.href))e.respondWith(caches.open(CACHE).then(async c=>(await c.match(url.href))||fetch(url.href)))
});
