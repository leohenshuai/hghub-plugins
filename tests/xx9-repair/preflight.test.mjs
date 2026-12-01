// Offline regression: node --test tests/xx9-repair/preflight.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const file = new URL('../../plugins/xx9.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replace('  return {\n    home:', '  return { __lineWorks: lineWorks, __pickLine: pickLine,\n    home:');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
class PluginError extends Error { constructor(code, message) { super(message); this.code = code; } }
const media = '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="https://cdn.example/key"\n#EXTINF:3,\nhttps://cdn.example/first.ts\n#EXT-X-ENDLIST\n';
const ok = data => ({ok:true,status:200,data});
function setup(fetch) { return factory({PluginError,http:{fetch}}); }
function good(req) { return ok(req.responseType === 'text' ? media : new Uint8Array(req.url.endsWith('/key') ? 16 : 1024)); }
const cfg = {lines:[{line:'https://one.example'},{line:'https://two.example'}]};

test('long valid manifest gets 10s, key/first segment retain 5s and Range', async () => {
 const seen=[];
 const api=setup(async req=>{seen.push(req);if(req.responseType==='text') { if(req.timeoutMs<6000)throw new PluginError('TIMEOUT','large manifest');return ok(media+'#'.repeat(245515-media.length)); }return good(req);});
 assert.equal(await api.__lineWorks('https://one.example/index.m3u8',{}),true);
 assert.equal(seen[0].timeoutMs,10000);
 assert.ok(seen.slice(1).every(r=>r.timeoutMs===5000));
 assert.equal(seen.find(r=>r.url.endsWith('.ts')).headers.Range,'bytes=0-1023');
});

test('network failure falls back to a genuinely passing line', async () => {
 const api=setup(async req=>{if(req.url.startsWith(cfg.lines[0].line))throw new PluginError('NETWORK','down');return good(req);});
 assert.equal(await api.__pickLine(cfg,'/index.m3u8',{}),1);
});

test('all 404 remains NETWORK with stage-specific diagnosis, never a manufactured stream', async () => {
 const api=setup(async()=>({ok:false,status:404,data:''}));
 await assert.rejects(api.__pickLine(cfg,'/index.m3u8',{}),e=>e.code==='NETWORK'&&/2\/2 条线路的播放清单均返回 HTTP 404/.test(e.message));
});

test('mixed manifest failures do not falsely claim every line returned 404', async () => {
 const api=setup(async req=>req.url.startsWith(cfg.lines[0].line)?({ok:false,status:404,data:''}):({ok:false,status:503,data:''}));
 await assert.rejects(api.__pickLine(cfg,'/index.m3u8',{}),e=>e.code==='NETWORK'&&!/均返回 HTTP 404/.test(e.message));
});

test('bad key/empty fragment/non-HLS do not pass', async () => {
 for(const mode of ['key','fragment','manifest']) {
  const api=setup(async req=>mode==='manifest'&&req.responseType==='text'?ok('<html>parking</html>'):mode==='key'&&req.url.endsWith('/key')?ok(new Uint8Array(15)):mode==='fragment'&&req.url.endsWith('.ts')?ok(new Uint8Array(0)):good(req));
  assert.equal(await api.__lineWorks('https://one.example/index.m3u8',{}),false);
 }
});

for(const code of ['CANCELLED','AUTH_REQUIRED','AUTH_INVALID','AUTH_EXPIRED','CONTENT_LOCKED','RATE_LIMITED','INTERACTION_REQUIRED']) {
 for(const stage of ['manifest','key','fragment']) test(`${code} at ${stage} propagates through picker`,async()=>{
  const error=new PluginError(code,'terminal');
  const api=setup(async req=>{if(stage==='manifest'&&req.responseType==='text'||stage==='key'&&req.url.endsWith('/key')||stage==='fragment'&&req.url.endsWith('.ts'))throw error;return good(req);});
  await assert.rejects(api.__pickLine(cfg,'/index.m3u8',{}),e=>e===error);
 });
}

for(const [status,code] of [[401,'AUTH_REQUIRED'],[429,'RATE_LIMITED']]) test(`HTTP ${status} is ${code}, not NETWORK`,async()=>{
 const api=setup(async()=>({ok:false,status,data:''}));
 await assert.rejects(api.__pickLine(cfg,'/index.m3u8',{}),{code});
});

test('HTTP downgrade and insecure references never pass',async()=>{
 const seen=[];
 const api=setup(async req=>{seen.push(req.url);return {...good(req),url:'http://cdn.example/insecure'};});
 assert.equal(await api.__lineWorks('https://one.example/index.m3u8',{}),false);
 assert.equal(await api.__lineWorks('http://one.example/index.m3u8',{}),false);
 assert.deepEqual(seen,['https://one.example/index.m3u8']);
});

test('resolvePlayback shares 25s across API, remembered sid and fallback; failed sid not retried',async()=>{
 const realNow=Date.now; let clock=100000;Date.now=()=>clock;
 const seen=[]; const text=new TextEncoder();
 const vod={id:1752678,vodFullPlayUrl:[{addr:'/index.m3u8',type:'test'}]};
 const store={config:cfg,jwt:'mock-jwt',accessToken:'mock-token',apiBase:'https://api.example'};
 try {
  const api=factory({PluginError,storage:{get:async k=>store[k],set:async()=>{}},codec:{utf8Encode:s=>text.encode(s),base64Encode:()=>'',base64Decode:()=>new Uint8Array(),utf8Decode:b=>new TextDecoder().decode(b)},crypto:{aesEncrypt:()=>new Uint8Array(),aesDecrypt:()=>text.encode(JSON.stringify({code:'0000',result:{vod}}))},http:{fetch:async req=>{
   seen.push({url:req.url,timeout:req.timeoutMs,at:clock});
   if(req.url.startsWith('https://api.example')){clock+=3000;return ok(JSON.stringify({data:'mock',time:0}));}
   if(req.url.startsWith(cfg.lines[0].line)){clock+=req.timeoutMs;throw new PluginError('TIMEOUT','remembered line slow');}
   if(req.responseType==='text'){clock+=req.timeoutMs;return good(req);}
   clock+=req.timeoutMs;throw new PluginError('TIMEOUT','fragment slow');
  }}});
  await assert.rejects(api.media.resolvePlayback({mediaId:'1752678',episodeId:'0',serverId:'0'},{}),{code:'TIMEOUT'});
  assert.ok(clock<=125000);
  assert.equal(seen.filter(r=>r.url.startsWith(cfg.lines[0].line)).length,1);
  assert.ok(seen.every(r=>r.at+r.timeout<=125000));
  assert.ok(seen.some(r=>r.timeout<5000));
 } finally {Date.now=realNow;}
});
