// Usage: serve native/ over HTTPS and select Launch GIMP.
import {installGimpBridge,createGimpAdapter} from './copilot-bridge.mjs';
const byId=id=>document.getElementById(id),bridge=installGimpBridge(window,document);
const status=byId('boot-status');
let vm,adapter;
async function isolate() {
 if(window.crossOriginIsolated)return true;
 if(!window.isSecureContext||!('serviceWorker' in navigator))throw Error('HTTPS and service workers are required.');
 status.textContent='Preparing isolated browser memory…';
 await navigator.serviceWorker.register('./coi-serviceworker.js',{scope:'./',updateViaCache:'none'});
 await navigator.serviceWorker.ready;
 if(!navigator.serviceWorker.controller)await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Browser memory preparation timed out. Refresh to retry.')),15000);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve();},{once:true});
 });
 if(sessionStorage.getItem('gimp-isolation-reload')===location.href)throw Error('This browser blocked isolated memory. Use a current desktop Chrome or Edge browser.');
 sessionStorage.setItem('gimp-isolation-reload',location.href);location.reload();return false;
}
try {
 if(await isolate()) {
  sessionStorage.removeItem('gimp-isolation-reload');
  const sdk=await import('./runtime/sdk/web.mjs');
  const support=await sdk.checkSupport();
  if(!support.ok)throw Error('Required WebAssembly capabilities are unavailable: '+JSON.stringify(support));
  byId('start').onclick=async()=>{
   byId('start').disabled=true;status.textContent='Booting the isolated application. The first launch can take several minutes…';
   try {
    const canvas=byId('gimp-canvas'),ctx=canvas.getContext('2d');
    vm=await sdk.createKernel({worker:true,distro:new URL('./runtime/gimp.erofs',location.href).href,memoryMiB:2048,display:{width:1200,height:800},disks:[{kind:'data',template:'bundled',backend:'opfs',name:'gimp-browser-projects',version:'v1'}]});
    adapter=createGimpAdapter({vm,canvas,crypto});
    const run=async script=>{const r=await vm.exec('sh',['-c',script],{user:'root'});if(r.exitCode)throw Error(String(r.stderr||r.stdout).slice(-1000));return r;};
    await run('mkdir -p /home/user/projects; Xorg :0 -nolisten tcp >/tmp/xorg.log 2>&1 &');
    await run('DISPLAY=:0 openbox >/tmp/openbox.log 2>&1 &');
    await run('DISPLAY=:0 GEGL_THREADS=1 GEGL_USE_OPENCL=no gimp --no-splash >/tmp/gimp.log 2>&1 &');
    canvas.hidden=false;byId('launch').hidden=true;byId('launch').style.display='none';
    let painting=false;
    const paint=async()=>{if(painting)return;painting=true;try{const f=await vm.readFrame();if(f)ctx.putImageData(new ImageData(f.data,f.width,f.height),0,0);}catch(error){byId('copilot-status').textContent=error.message;}finally{painting=false;requestAnimationFrame(paint);}};
    requestAnimationFrame(paint);
    const point=event=>{const box=canvas.getBoundingClientRect(),scale=Math.min(box.width/canvas.width,box.height/canvas.height);return [(event.clientX-box.left-(box.width-canvas.width*scale)/2)/scale,(event.clientY-box.top-(box.height-canvas.height*scale)/2)/scale];};
    // The SDK's absolute pointer accepts 0..1, rather than pixel coordinates.
    const movePointer=event=>{const [x,y]=point(event);vm.evdev.moveTo((x+.5)/canvas.width,(y+.5)/canvas.height);};
    canvas.addEventListener('pointermove',movePointer);
    canvas.addEventListener('pointerdown',event=>{canvas.focus();canvas.setPointerCapture(event.pointerId);movePointer(event);vm.evdev.tabletButton(sdk.domButtonToLinux(event.button),true);event.preventDefault();});
    canvas.addEventListener('pointerup',event=>{vm.evdev.tabletButton(sdk.domButtonToLinux(event.button),false);event.preventDefault();});
    canvas.addEventListener('wheel',event=>{vm.evdev.tabletWheel(-Math.sign(event.deltaY));event.preventDefault();},{passive:false});
    for(const [eventType,down] of [['keydown',true],['keyup',false]])canvas.addEventListener(eventType,event=>{const code=sdk.domCodeToLinux(event.code);if(code){vm.evdev.key(code,down);event.preventDefault();}});
    canvas.addEventListener('blur',()=>vm.evdev.releaseAll());
    byId('copilot-status').textContent='GIMP is starting. Waiting for its image tools…';
    const deadline=Date.now()+600000;let ready=false;
    while(Date.now()<deadline){try{const r=await adapter.call({type:'check_server'});if(r.running){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,1500));}
    if(!ready)throw Error('GIMP started but its tools did not become ready within ten minutes. Reload to retry.');
    bridge.start(adapter);byId('import').disabled=false;byId('copilot-status').textContent='GIMP ready. Connect Copilot when needed.';
   }catch(error){status.textContent=error.message;byId('copilot-status').textContent=error.message;byId('launch').hidden=false;byId('launch').style.display='grid';}
  };
  byId('import').onclick=()=>byId('image-upload').click();
  byId('image-upload').onchange=async event=>{
   const file=event.target.files[0];if(!file)return;
   byId('import').disabled=true;byId('copilot-status').textContent='Opening '+file.name+'…';
   try{
    if(file.size>32*1024*1024)throw Error('Choose an image smaller than 32 MiB for this experimental runtime.');
    const mem=new sdk.MemoryFs();mem.writeFile('/image',new Uint8Array(await file.arrayBuffer()));
    const mounted=await vm.mount('/mnt/image-upload',mem,{readOnly:true});
    try{const name=file.name.replace(/[^A-Za-z0-9._-]/g,'_').slice(-90);const path='/home/user/projects/import-'+crypto.randomUUID()+'-'+name;
     const result=await vm.exec('cp',['/mnt/image-upload/image',path],{user:'root'});if(result.exitCode)throw Error(result.stderr);
     await adapter.call({type:'open_image',params:{file_path:path}});await vm.sync();
     byId('copilot-status').textContent='Opened '+file.name+'.';
    }finally{await mounted.unmount();}
   }catch(error){byId('copilot-status').textContent='Open failed: '+error.message;}finally{event.target.value='';byId('import').disabled=false;}
  };
 }
}catch(error){status.textContent=error.message;byId('start').disabled=true;}
