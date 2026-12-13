// Usage: serve native/ over HTTPS and select Launch GIMP.
import {installGimpBridge,createGimpAdapter} from './copilot-bridge.mjs';
const byId=id=>document.getElementById(id),bridge=installGimpBridge(window,document);
const status=byId('boot-status');
let vm,adapter;
byId('reload').onclick=()=>location.reload();
byId('close-details').onclick=()=>byId('startup-dialog').close();
byId('diagnostics').onclick=async()=>{
 const log=byId('startup-log');log.textContent='Reading application startup logs…';byId('startup-dialog').showModal();
 try{
  const result=await vm.exec('python3',['-c',`import pathlib,json
paths={'gimp':'/tmp/gimp.log','openbox':'/tmp/openbox.log','xorg':'/tmp/xorg.log','input_settings':'/root/.config/GIMP/3.0/devicerc','session_settings':'/root/.config/GIMP/3.0/sessionrc'}
print(json.dumps({name:pathlib.Path(path).read_text(errors='replace')[-6000:] if pathlib.Path(path).exists() else 'No file' for name,path in paths.items()}))`],{user:'root'});
  if(result.exitCode)throw Error(result.stderr||result.stdout);
  log.textContent=Object.entries(JSON.parse(result.stdout)).map(([name,body])=>name+'\n'+body).join('\n\n');
 }catch(error){log.textContent=error.message;}
};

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
    adapter=createGimpAdapter({vm,canvas,crypto,MemoryFs:sdk.MemoryFs});byId('diagnostics').disabled=false;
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
    let nextLogCheck=0;
    while(Date.now()<deadline){
     try{const r=await adapter.call({type:'check_server'});if(r.running){ready=true;break;}}catch{}
     if(Date.now()>=nextLogCheck){
      nextLogCheck=Date.now()+15000;
      const log=await vm.exec('sh',['-c','tail -c 4096 /tmp/gimp.log'],{user:'root'});
      if(String(log.stdout).includes('gimp: fatal error:'))throw Error('GIMP crashed during startup. Open Startup details for the native error log. Reload to retry; saved projects remain in browser storage.');
     }
     await new Promise(resolve=>setTimeout(resolve,1500));
    }
    if(!ready)throw Error('GIMP started but its tools did not become ready within ten minutes. Reload to retry.');
    // Configure idle behavior after the native display and GIMP are running.
    const awake=await vm.exec('python3',['-c',`import ctypes
x=ctypes.CDLL('libX11.so.6');x.XOpenDisplay.restype=ctypes.c_void_p;x.XOpenDisplay.argtypes=[ctypes.c_char_p]
d=x.XOpenDisplay(b':0')
if not d:raise RuntimeError('Application display is unavailable')
x.XSetScreenSaver.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_int];x.XSetScreenSaver(d,0,0,2,2)
e=ctypes.CDLL('libXext.so.6');e.DPMSQueryExtension.argtypes=[ctypes.c_void_p,ctypes.POINTER(ctypes.c_int),ctypes.POINTER(ctypes.c_int)]
a=ctypes.c_int();b=ctypes.c_int()
if e.DPMSQueryExtension(d,ctypes.byref(a),ctypes.byref(b)):
 e.DPMSDisable.argtypes=[ctypes.c_void_p];e.DPMSDisable(d)
x.XSync.argtypes=[ctypes.c_void_p,ctypes.c_int];x.XSync(d,0)
x.XCloseDisplay.argtypes=[ctypes.c_void_p];x.XCloseDisplay(d)
`],{user:'root'});
    if(awake.exitCode)throw Error('Display setup failed: '+(awake.stderr||awake.stdout));
    bridge.start(adapter);byId('diagnostics').hidden=true;byId('import').disabled=false;byId('copilot-status').textContent='GIMP ready. Connect Copilot when needed.';
   }catch(error){byId('reload').hidden=false;status.textContent=error.message;byId('copilot-status').textContent=error.message;byId('launch').hidden=false;byId('launch').style.display='grid';}
  };
  byId('import').onclick=()=>byId('image-upload').click();
  byId('image-upload').onchange=async event=>{
   const file=event.target.files[0];if(!file)return;
   byId('import').disabled=true;byId('copilot-status').textContent='Opening '+file.name+'…';
   try{
    if(file.size>32*1024*1024)throw Error('Choose an image smaller than 32 MiB for this experimental runtime.');
    await adapter.importImage(new Uint8Array(await file.arrayBuffer()),file.name);
    byId('copilot-status').textContent='Opened '+file.name+'.';
   }catch(error){byId('copilot-status').textContent='Open failed: '+error.message;}finally{event.target.value='';byId('import').disabled=false;}
  };
 }
}catch(error){status.textContent=error.message;byId('start').disabled=true;}
