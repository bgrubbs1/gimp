// Usage: installGimpBridge(window, document).start(adapter) after native startup.
const EDITOR_ORIGIN = /^https:\/\/[a-z0-9]+\.assets\.github\.dev$/;
const ID = /^[a-f0-9-]{36}$/;
const OPS = new Set(['inspect', 'screenshot', 'python', 'projects', 'save', 'open', 'import']);

export function installGimpBridge(win, doc) {
  const button = doc.getElementById('connect-copilot');
  const status = doc.getElementById('copilot-status');
  let adapter, peer, connected = false, halted = false, queued = 0;
  let serial = Promise.resolve();
  const send = data => peer && win.parent.postMessage({...data, channel: peer.channel}, peer.origin);
  const connection = () => send({type:'gimp-bridge-connection', connected:connected && !!adapter && !halted});
  const announce = () => {
    if (win.parent !== win) win.parent.postMessage({type:'gimp-bridge-ready'}, '*');
  };
  button.onclick = () => {
    if (!adapter || !peer || halted) return;
    connected = !connected;
    button.textContent = connected ? 'Disconnect Copilot' : 'Connect Copilot';
    status.textContent = connected ? 'Personal Copilot can use approved document tools.' : 'Copilot disconnected.';
    connection();
  };
  win.addEventListener('message', event => {
    const message = event.data;
    if (event.source !== win.parent || !EDITOR_ORIGIN.test(event.origin)) return;
    if (message?.type === 'gimp-bridge-hello' && typeof message.channel === 'string' && ID.test(message.channel)) {
      if (peer && (peer.origin !== event.origin || peer.channel !== message.channel)) return;
      peer = {origin:event.origin, channel:message.channel};
      button.disabled = !adapter || halted;
      connection();
      return;
    }
    if (!peer || event.origin !== peer.origin || message?.channel !== peer.channel || message.type !== 'gimp-call' || !ID.test(message.id || '')) return;
    if (queued >= 8) { send({type:'gimp-response',id:message.id,ok:false,error:'Too many queued requests.'}); return; }
    queued++;
    const run = async () => {
      let timer;
      try {
        if (!connected || !adapter || halted) throw Error('Launch browser Gimp and choose Connect Copilot first.');
        if (!OPS.has(message.operation)) throw Error('Unknown Gimp operation.');
        if (JSON.stringify(message.input || {}).length > 220000) throw Error('Tool input is too large.');
        const result = await Promise.race([
          adapter.request(message.operation, message.input || {}),
          new Promise((_, reject) => {timer = setTimeout(() => {
            halted = true; connected = false; button.disabled = true;
            status.textContent = 'Gimp timed out. Reload before retrying; an operation may still finish.';
            connection(); reject(Error(status.textContent));
          }, 110000);}),
        ]);
        if (connected) send({type:'gimp-response',id:message.id,ok:true,result});
      } catch (error) {send({type:'gimp-response',id:message.id,ok:false,error:String(error.message)});}
      finally {clearTimeout(timer); queued--;}
    };
    serial = serial.then(run, run);
  });
  announce();
  return {start(runtime) {adapter = runtime; button.disabled = !peer; status.textContent = 'Choose Connect Copilot to enable document tools.'; announce(); connection();}};
}

const PROJECTS = '/home/user/projects';
export function projectPath(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,79}\.xcf$/.test(name)) throw Error('Use an XCF filename without folders, at most 84 characters.');
  return `${PROJECTS}/${name}`;
}

// This socket exists only inside the offline guest. No host port is opened.
export const CLIENT = `import sys,socket,json
s=socket.create_connection(('127.0.0.1',9877),timeout=2)
s.settimeout(100)
try:
 s.sendall(sys.stdin.buffer.read());data=b''
 while len(data)<2000000:
  chunk=s.recv(65536)
  if not chunk:raise RuntimeError('GIMP bridge closed before a complete reply')
  data+=chunk
  try:
   result=json.loads(data);print(json.dumps(result));break
  except json.JSONDecodeError:pass
 else:raise RuntimeError('GIMP reply exceeded 2 MB')
finally:s.close()
`;

export function createGimpAdapter({vm, canvas, crypto, MemoryFs, fetchImage = fetch}) {
  const exec = async code => {
    const result = await vm.exec('python3', ['-c', code], {user:'root'});
    if (result.exitCode) throw Error(String(result.stderr || result.stdout).slice(-2000));
    return result.stdout;
  };
  const call = async payload => {
    const result = await vm.exec('python3', ['-c', CLIENT], {input:JSON.stringify(payload),user:'root'});
    if (result.exitCode) throw Error(String(result.stderr || result.stdout).slice(-2000));
    const response = JSON.parse(result.stdout);
    if (response.status !== 'success') throw Error(String(response.error || 'GIMP command failed').slice(0,2000));
    return response.results;
  };
  const fileInfo = async file => JSON.parse(await exec(`import pathlib,hashlib,json
p=pathlib.Path(${JSON.stringify(file)})
with p.open('rb') as f:
 if not f.read(9).startswith(b'gimp xcf '):raise RuntimeError('Saved file is not an XCF project')
print(json.dumps({'name':p.name,'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}))`));
  const importImage = async (bytes, name) => {
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 32*1024*1024) throw Error('Choose an image between 1 byte and 32 MiB.');
    const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
    const path=PROJECTS+'/import-'+crypto.randomUUID()+'-'+name.replace(/[^A-Za-z0-9._-]/g,'_').slice(-90);
    const mem=new MemoryFs(); mem.writeFile('/image',bytes);
    const mounted=await vm.mount('/mnt/image-upload',mem,{readOnly:true});
    try {
      const result=await vm.exec('cp',['/mnt/image-upload/image',path],{user:'root'});
      if(result.exitCode)throw Error(result.stderr || 'Image copy failed.');
      const copied=(await exec(`import hashlib
print(hashlib.sha256(open(${JSON.stringify(path)},'rb').read()).hexdigest())`)).trim();
      if(copied!==sha256)throw Error('Imported image checksum mismatch.');
      await call({type:'open_image',params:{file_path:path}}); await vm.sync();
      return {name,bytes:bytes.length,sha256,image:await call({type:'get_image_metadata'})};
    } finally { await mounted.unmount(); }
  };
  return {call, importImage, async request(operation, input) {
    if(operation==='import') {
      if(input.name!=='public-duck.jpg')throw Error('Unknown public sample. Use Open image for your own photos.');
      const response=await fetchImage(new URL('./samples/public-duck.jpg',import.meta.url),{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
      if(!response.ok)throw Error('Public sample download failed: '+response.status);
      const bytes=new Uint8Array(await response.arrayBuffer());
      const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if(hash!=='d5a4bf466265ad6abed79a622bb2db634920250bfcd647c3e0aa26f82e2af423')throw Error('Public sample checksum mismatch.');
      return importImage(bytes,input.name);
    }

    if (operation === 'inspect') return {image:await call({type:'get_image_metadata'})};
    if (operation === 'python') {
      if (typeof input.code !== 'string' || !input.code.length || input.code.length > 16000) throw Error('Python must contain 1 to 16000 characters.');
      return {output:await call({cmds:[input.code]})};
    }
    if (operation === 'screenshot') {
      const image=canvas.toDataURL('image/png').split(',',2)[1];
      if (image.length>2800000) throw Error('GIMP screenshot exceeds the image limit.');
      return {image,width:canvas.width,height:canvas.height};
    }
    if (operation === 'projects') return JSON.parse(await exec(`import pathlib,json
p=pathlib.Path(${JSON.stringify(PROJECTS)});p.mkdir(parents=True,exist_ok=True)
print(json.dumps({'projects':[{'name':f.name,'bytes':f.stat().st_size} for f in sorted(p.glob('*.xcf'))][:200]}))`));
    const file=projectPath(input.name);
    if (operation === 'save') {
      const pending=PROJECTS+'/.pending-'+crypto.randomUUID()+'.xcf';
      await exec(`import pathlib
p=pathlib.Path(${JSON.stringify(file)});p.parent.mkdir(parents=True,exist_ok=True)
if p.exists() and not ${input.overwrite === true ? 'True' : 'False'}:raise RuntimeError('Project already exists; explicit overwrite is required')`);
      await call({type:'save_xcf',params:{file_path:pending}});
      const info=await fileInfo(pending);
      await exec(`import os
${input.overwrite === true ? `os.replace(${JSON.stringify(pending)},${JSON.stringify(file)})` : `os.link(${JSON.stringify(pending)},${JSON.stringify(file)})\nos.unlink(${JSON.stringify(pending)})`}`);
      await vm.sync();
      return {...info,name:input.name};
    }
    if (operation === 'open') {
      const info=await fileInfo(file);
      await call({type:'open_image',params:{file_path:file}});
      return {...info,image:await call({type:'get_image_metadata'})};
    }
    throw Error('Unknown GIMP operation.');
  }};
}

