const C='cahier-v1';
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={t:'⏰ Rappel du Carnet',b:e.data?e.data.text():''}}
e.waitUntil(self.registration.showNotification(d.t||'⏰ Rappel du Carnet',{body:d.b||'',tag:'carnet-'+(d.id||'rappel'),requireInteraction:true,renotify:true,data:{u:'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{const c=l.find(x=>'focus' in x);return c?c.focus():clients.openWindow('./')}))});
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
e.respondWith(fetch(r,{cache:'no-store'}).then(x=>{const c=x.clone();caches.open(C).then(k=>k.put(r,c));return x}).catch(()=>caches.match(r).then(m=>m||caches.match('./'))))});
