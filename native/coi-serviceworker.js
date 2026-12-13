// Scoped to /gimp/native/. The virtual read-only disk uses bounded, verified shards.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
let manifest;
async function diskResponse(request) {
  manifest ||= fetch(new URL('./runtime/root-manifest.json',self.registration.scope)).then(r=>{if(!r.ok)throw Error('Missing GIMP disk manifest');return r.json();});
  const m=await manifest,range=request.headers.get('Range');
  const match=/^bytes=(\d+)-(\d*)$/.exec(range||'');
  if(!match)return new Response('A byte range is required',{status:416,headers:{'Content-Range':`bytes */${m.bytes}`}});
  const start=Number(match[1]),end=match[2]?Number(match[2]):Math.min(start+1048575,m.bytes-1);
  if(start>end||end>=m.bytes||end-start>16777216)return new Response('Invalid byte range',{status:416});
  const pieces=[],cache=await caches.open('gimp-root-'+m.sha256);
  for(let index=Math.floor(start/m.chunkBytes);index<=Math.floor(end/m.chunkBytes);index++) {
    const part=m.parts[index],url=new URL('./runtime/'+part.file,self.registration.scope).href;
    let response=await cache.match(url);
    if(!response){
      response=await fetch(url);if(!response.ok)throw Error('GIMP disk shard download failed');
      const bytes=await response.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      if(hash!==part.sha256)throw Error('GIMP disk shard integrity check failed');
      response=new Response(bytes);await cache.put(url,response.clone());
    }
    const bytes=new Uint8Array(await response.arrayBuffer()),base=index*m.chunkBytes;
    pieces.push(bytes.subarray(Math.max(0,start-base),Math.min(bytes.length,end-base+1)));
  }
  return new Response(new Blob(pieces),{status:206,headers:{'Content-Type':'application/octet-stream','Content-Range':`bytes ${start}-${end}/${m.bytes}`,'Accept-Ranges':'bytes','ETag':'"'+m.sha256+'"'}});
}
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
  if(request.cache==='only-if-cached'&&request.mode!=='same-origin')return;
  event.respondWith((async()=>{
    const response=url.pathname===new URL('./runtime/gimp.erofs',self.registration.scope).pathname?await diskResponse(request):await fetch(request,request.mode==='navigate'?{cache:'no-cache'}:undefined);
    if(response.type==='opaque'||response.status===0)return response;
    const headers=new Headers(response.headers);
    headers.set('Document-Isolation-Policy','isolate-and-require-corp');
    headers.set('Cross-Origin-Opener-Policy','same-origin');
    headers.set('Cross-Origin-Embedder-Policy','require-corp');
    headers.set('Cross-Origin-Resource-Policy','same-origin');
    headers.delete('Content-Encoding');headers.delete('Content-Length');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  })());
});
