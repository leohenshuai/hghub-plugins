// Synthetic HTTP-only preflight regression. No upstream URLs, media, keys or decoding.
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
export function run(plugin = 'avjb', baseline = false) {
  const root = new URL('../../', import.meta.url);
  const source = baseline ? execFileSync('git', ['show', 'bead33a:plugins/' + plugin + '.js'], {cwd: root, encoding:'utf8'}) : fs.readFileSync(new URL('plugins/' + plugin + '.js', root), 'utf8');
  const start = source.indexOf('  async function verifiedHls(');
  const helper = source.slice(start, source.indexOf('\n  return {', start));
  const harness = `
class PluginError extends Error { constructor(code, message) { super(message); this.code=code; } }
const URL = class {
  constructor(s, base) {
    this.href=/^https?:/.test(s)?s:base.slice(0,base.lastIndexOf('/')+1)+s;
    this.hostname=this.href.split('/')[2].split(':')[0];
  }
}; // Test-only URL shim, not a claim of WHATWG/native-host validation.
const manifest = '#EXTM3U\\n#EXTINF:1,\\npart.ts?private=query\\n#EXT-X-ENDLIST\\n';
function ok(data,url,status=200) { return {ok:status>=200&&status<300,status,data,url}; }
let requests=[], fetchImpl, tests=0;
const hg={PluginError,http:{fetch:async r=>{ requests.push(r); return fetchImpl(r); }}};
${helper}
function assert(x,m) { if(!x)throw Error(m); }
const ctx={signal:{aborted:false}};
const streams=[{url:'https://one.example/index.m3u8?private=query',headers:{Referer:'https://site.example/'}},{url:'https://two.example/index.m3u8?private=query',headers:{}}];
async function test(name,fn) { requests=[];ctx.signal.aborted=false; await fn();tests++; }
async function reject(code,fn,check) { let e;try{await fn();}catch(x){e=x;}assert(e&&e.code===code,'expected '+code);if(check)check(e);return e; }
(async()=>{
 await test('manifest500',async()=>{fetchImpl=async r=>ok('',r.url,500);await reject('UPSTREAM_ERROR',()=>verifiedHls(streams,ctx),e=>assert(e.message.includes('two.example')&&e.message.includes('清单')&&e.message.includes('500'),'missing manifest host/stage'));assert(requests.length===2,'bounded candidates');});
 await test('segment500',async()=>{fetchImpl=async r=>r.responseType==='text'?ok(manifest,r.url):ok('',r.url,500);await reject('UPSTREAM_ERROR',()=>verifiedHls(streams,ctx),e=>assert(e.message.includes('two.example')&&e.message.includes('首片'),'missing segment host/stage'));assert(requests.length===4,'one request per stage/route');});
 await test('network-context',async()=>{fetchImpl=async()=>{throw new PluginError('NETWORK','raw secret path');};await reject('NETWORK',()=>verifiedHls(streams,ctx),e=>assert(e.message.includes('two.example')&&e.message.includes('清单')&&!e.message.includes('private')&&!e.message.includes('raw secret'),'network metadata only'));});
 await test('fallback-same-item',async()=>{fetchImpl=async r=>r.url.includes('one.example')?ok('',r.url,500):ok(r.responseType==='text'?manifest:new Uint8Array([71,0,0]),r.url);const out=await verifiedHls(streams,ctx);assert(out.length===1&&out[0]===streams[1],'same item candidate fallback');assert(requests.length===3,'finite fallback');assert(requests.every(r=>r.retry===0&&r.timeoutMs<=4000&&r.signal===ctx.signal),'budget and cancellation signal');});
 for(const code of ['AUTH_REQUIRED','CONTENT_LOCKED','RATE_LIMITED','CANCELLED','UNSUPPORTED','INTERNAL']) await test(code,async()=>{const original=new PluginError(code,'sentinel');fetchImpl=async()=>{throw original;};assert(await reject(code,()=>verifiedHls(streams,ctx))===original,'terminal identity');assert(requests.length===1,'no fallback for terminal errors');});
 for(const pair of [[401,'AUTH_REQUIRED'],[429,'RATE_LIMITED']])await test('http'+pair[0],async()=>{fetchImpl=async r=>ok('',r.url,pair[0]);await reject(pair[1],()=>verifiedHls(streams,ctx));assert(requests.length===1,'permission/limit stop');});
 await test('pre-cancelled',async()=>{ctx.signal.aborted=true;fetchImpl=async()=>{throw Error('must not fetch');};await reject('CANCELLED',()=>verifiedHls(streams,ctx));assert(!requests.length,'no cancelled request');});
 await test('cancel-in-flight',async()=>{fetchImpl=async()=>{ctx.signal.aborted=true;throw new PluginError('NETWORK','cancel race');};await reject('CANCELLED',()=>verifiedHls(streams,ctx));assert(requests.length===1,'no fallback after cancel');});
 await test('time-budget',async()=>{const now=Date.now;let t=0;Date.now=()=>t;try{fetchImpl=async()=>{t=18001;throw new PluginError('TIMEOUT','timeout');};await reject('TIMEOUT',()=>verifiedHls(streams,ctx));assert(requests.length===1,'no request after 18s');}finally{Date.now=now;}});
 await test('not-empty-success',async()=>{fetchImpl=async r=>ok('<html>not playlist</html>',r.url);await reject('UPSTREAM_CHANGED',()=>verifiedHls(streams,ctx));});
 console.log('${plugin}: '+tests+' HTTP-only fixture cases PASS');
})().catch(e=>{console.log('FAIL '+e.message);globalThis.fixtureFailed=true;});
`;
  const context=vm.createContext({console,Uint8Array,setTimeout,clearTimeout});
  vm.runInContext(harness,context);
  // All fake requests resolve immediately; wait for the async fixture job chain.
  return new Promise(resolve=>setTimeout(()=>{
    if(context.fixtureFailed) process.exitCode=1;
    const tmp='/root/hghub-'+plugin+'20-'+(baseline?'baseline':'current')+'-qjs.js';
    fs.writeFileSync(tmp,harness.replace(/console\.log/g,'print')+'\n');
    try {const out=execFileSync('qjs',[tmp],{encoding:'utf8'});process.stdout.write('QuickJS: '+out);if(out.includes('FAIL '))process.exitCode=1;}
    catch(e){process.stdout.write('QuickJS failed\n');process.exitCode=1;}
    resolve();
  },100));
}
if(process.argv[1]===new URL(import.meta.url).pathname)await run('avjb',process.argv.includes('--baseline'));
