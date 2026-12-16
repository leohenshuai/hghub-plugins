// Opt-in live technical probe: entry navigation and tags endpoint ONLY.
// Never requests catalogue items, detail, images, manifests, keys or media.
import fs from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source = await fs.readFile(new URL('../../plugins/mwxk62.js', import.meta.url), 'utf8');
const factory = (await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
class PluginError extends Error { constructor(code,message,options={}) { super(message);this.code=code;this.details=options.details; } }
const cache = new Map(), calls = [];
const hg = { PluginError, codec: {base64Decode:s=>new Uint8Array(Buffer.from(s,'base64')),utf8Encode:s=>new Uint8Array(Buffer.from(s)),utf8Decode:b=>Buffer.from(b).toString('utf8')}, storage: {get:async()=>undefined,set:async()=>{}}, http:{fetch:async req=>{
  const u = new URL(req.url);
  assert.ok((u.origin==='https://62mwxk.com'&&u.pathname==='/home.htm')||u.pathname==='/api/movie/tags', 'refuse content endpoint');
  if(cache.has(req.url)) return cache.get(req.url);
  const args=['--compressed','-sS','--max-time',String(Math.max(1,Math.floor(req.timeoutMs/1000))),'-w','\n%{http_code}',req.url];
  for(const [k,v] of Object.entries(req.headers||{}))args.push('-H',k+': '+v);
  const result=spawnSync('curl',args,{encoding:'utf8',maxBuffer:2*1024*1024});
  if(result.status!==0){calls.push({origin:u.origin,path:u.pathname,curlExit:result.status});throw new PluginError('NETWORK','curl technical probe failed');}
  const split=result.stdout.lastIndexOf('\n'), status=Number(result.stdout.slice(split+1)), data=result.stdout.slice(0,split);
  const response={ok:status>=200&&status<300,status,data,url:req.url};cache.set(req.url,response);
  calls.push({origin:u.origin,path:u.pathname,status,bytes:Buffer.byteLength(data)});return response;
}}};
for(const method of ['home.getSections','catalog.list']){
  const api=factory(hg),[namespace,name]=method.split('.');
  try { await api[namespace][name](method==='catalog.list'?{categoryId:'26'}:{},{signal:new AbortController().signal});throw Error('unexpected successful source; investigate without fetching content'); }
  catch(error){assert.equal(error.code,'UPSTREAM_CHANGED');console.log(JSON.stringify({method,code:error.code,message:error.message,details:error.details}));}
}
console.log(JSON.stringify({requests:calls,sharedTechnicalResponseCache:true,scope:'entry-and-tags-only'}));
