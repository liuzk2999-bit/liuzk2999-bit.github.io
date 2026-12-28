const CACHE='zack-music-shanshui-3';
const shell=['index.html','music.css','player.js','landscape.jpg','icon.svg','manifest.json','icon-192.png','icon-512.png','apple-touch-icon.png'];
const root=new URL('./',self.location.href);
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(shell.map(p=>new Request(new URL(p,root),{cache:'reload'})));
 await self.skipWaiting()
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('zack-music-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim()
})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return;
 const p=u.pathname.slice(root.pathname.length)||'index.html';
 if(!shell.includes(p))return;
 // 只缓存应用界面，歌曲、留言和凭据不进缓存。
 e.respondWith((async()=>{
  const c=await caches.open(CACHE),key=new URL(p,root).href;
  try{
   const response=await fetch(e.request);
   if(response.ok){await c.put(key,response.clone()).catch(()=>{});return response}
   return await c.match(key)||response
  }catch{return await c.match(key)||Response.error()}
 })())
})
