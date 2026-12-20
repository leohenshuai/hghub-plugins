// CDN network-boundary fixtures only. Does not execute the page/token decoding path.
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
const src=fs.readFileSync(new URL('../../plugins/hkdoll.js',import.meta.url),'utf8');
const start=src.indexOf('  async function verifiedHls(');
const helper=src.slice(start,src.indexOf('\n  return {',start));
const harness=`
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
// Minimal test-only URL shim. Not native HGhub URL or HTTP validation.
const URL=class {constructor(u){this.hostname=u.split('/')[2];}};
let calls=0,impl;const ctx={signal:{aborted:false}};
const hg={PluginError,http:{fetch:async r=>{calls++;if(r.retry!==0||r.timeoutMs>4000||r.signal!==ctx.signal)throw Error('request contract');return impl(r);}}};
${helper}
function assert(v,m){if(!v)throw Error(m);}
async function rejection(code){let e;try{await verifiedHls([{url:'https://cdn.example/private.m3u8?secret=value',headers:{}}],ctx);}catch(x){e=x;}assert(e&&e.code===code,'expected '+code);return e;}
(async()=>{
for(const code of ['NETWORK','TIMEOUT']){calls=0;impl=async()=>{throw new PluginError(code,'raw private URL');};const e=await rejection(code);assert(calls===1&&e.message.includes('cdn.example')&&e.message.includes('清单')&&!e.message.includes('secret')&&!e.message.includes('raw private'),'network context');}
for(const code of ['CANCELLED','AUTH_REQUIRED','CONTENT_LOCKED','RATE_LIMITED','UNSUPPORTED','INTERNAL']){calls=0;const error=new PluginError(code,'sentinel');impl=async()=>{throw error;};assert(await rejection(code)===error&&calls===1,'terminal preservation');}
ctx.signal.aborted=true;calls=0;await rejection('CANCELLED');assert(!calls,'pre-cancel');ctx.signal.aborted=false;
impl=async r=>({ok:false,status:500,url:r.url,data:''});await rejection('UPSTREAM_ERROR');
console.log('hkdoll: 10 isolated CDN network fixture cases PASS (no protected decoding)');
})().catch(e=>{console.log('FAIL '+e.message);globalThis.fixtureFailed=true;});
`;
const context=vm.createContext({console,Uint8Array,setTimeout});vm.runInContext(harness,context);
await new Promise(r=>setTimeout(r,100));
if(context.fixtureFailed)process.exitCode=1;
const tmp='/root/hghub-hkdoll20-network-qjs.js';fs.writeFileSync(tmp,harness.replace(/console\.log/g,'print'));
const out=execFileSync('qjs',[tmp],{encoding:'utf8'});process.stdout.write('QuickJS: '+out);if(out.includes('FAIL '))process.exitCode=1;
