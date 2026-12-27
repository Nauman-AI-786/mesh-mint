// Network first, so an update is never hidden by an old copy. The cache is only for offline use.
self.addEventListener("fetch",e=>{if(e.request.method!=="GET"||!e.request.url.startsWith("http"))return;
e.respondWith(fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok){const copy=r.clone();caches.open("meshmint").then(c=>c.put(e.request,copy))}return r}).catch(()=>caches.match(e.request)))});
