// Usage: node native/tests/import.test.mjs
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createGimpAdapter} from '../copilot-bridge.mjs';
const bytes=new Uint8Array(await readFile(new URL('../samples/public-duck.jpg',import.meta.url)));
const hash='d5a4bf466265ad6abed79a622bb2db634920250bfcd647c3e0aa26f82e2af423';
let copied,opened=false,synced=false,unmounted=false;
class MemoryFs {writeFile(path,data){assert.equal(path,'/image');copied=data;}}
const vm={
 async mount(path,mem,options){assert.equal(path,'/mnt/image-upload');assert.equal(options.readOnly,true);return {async unmount(){unmounted=true;}};},
 async sync(){synced=true;},
 async exec(command,args,options){
  if(command==='cp')return {exitCode:0};
  if(options.input){const p=JSON.parse(options.input);if(p.type==='open_image')opened=true;return {exitCode:0,stdout:JSON.stringify({status:'success',results:p.type==='get_image_metadata'?{width:1024,height:693}:true})};}
  return {exitCode:0,stdout:hash+'\n'};
 }
};
const adapter=createGimpAdapter({vm,MemoryFs,crypto:webcrypto,fetchImage:async(url,options)=>{
 assert(url.href.endsWith('/native/samples/public-duck.jpg'));assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
 return new Response(bytes);
}});
const result=await adapter.request('import',{name:'public-duck.jpg'});
assert.equal(result.sha256,hash);assert.equal(result.bytes,bytes.length);assert.equal(result.image.width,1024);
assert.deepEqual(copied,bytes);assert(opened&&synced&&unmounted);
await assert.rejects(adapter.request('import',{name:'../secret'}),/Unknown public sample/);
const corrupted=createGimpAdapter({vm,MemoryFs,crypto:webcrypto,fetchImage:async()=>new Response(new Uint8Array([1,2,3]))});
await assert.rejects(corrupted.request('import',{name:'public-duck.jpg'}),/checksum mismatch/);
console.log('PASS: exact public image bytes, checksum rejection, guest transfer, metadata, sync and unmount');
