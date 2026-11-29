// Offline only. *.invalid hosts are fixtures, never live replacement CDNs.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const pluginPath=new URL('../../plugins/hkdoll.js',import.meta.url);
const source=fs.readFileSync(pluginPath,'utf8');
const {default:init,meta}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const codes=new Set(['AUTH_REQUIRED','AUTH_INVALID','AUTH_EXPIRED','NOT_FOUND','CONTENT_LOCKED','RATE_LIMITED','UPSTREAM_ERROR','UPSTREAM_CHANGED','INTERACTION_REQUIRED','NETWORK','TIMEOUT','CANCELLED','INVALID_ARGUMENT','UNSUPPORTED','INTERNAL','STORAGE_FULL']);
class PluginError extends Error {constructor(code,message){super(message);assert(codes.has(code),'illegal error code '+code);this.code=code;}}
const id='https://hongkongdollvideo.com/video/1efa18ebf40bb5e9.html';
const base='https://media.invalid/test/';
const xor=(s,k)=>Array.from(s,(c,i)=>(c.charCodeAt(0)^k.charCodeAt(i%k.length)).toString(16).padStart(2,'0')).join('');
function page(stream){const tail='1999999999',key=crypto.createHash('md5').update(tail).digest('hex').slice(8,24).split('').reverse().join('');
 const embed='https://hongkongdollvideo.com/embed/1efa18ebf40bb5e9/?token='+xor(JSON.stringify({stream}),key)+tail;
 const key2='0123456789abcdef0123456789abcdef';return '<script>var __PAGE__PARAMS__="'+xor(JSON.stringify({player:{embedUrl:embed}}),key2)+key2+'";</script>';}
const text=(data,url,status=200)=>({data,url,status,ok:status>=200&&status<300,headers:{}});
const ts=new Uint8Array(1024);ts[0]=ts[188]=ts[376]=0x47;
const media='#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nfirst.ts\n#EXT-X-ENDLIST\n';
const calls=[];let count=0;
async function run(name,options={},expected){calls.length=0;const signal={aborted:false};
 const hg={PluginError,endpoint:{current:null},crypto:{digest:(alg,d)=>new Uint8Array(crypto.createHash(alg).update(d).digest())},codec:{hexEncode:d=>Buffer.from(d).toString('hex')},http:{fetch:async req=>{
 calls.push(req);if(req.url===id)return text(options.page||page(options.stream||base+'index.m3u8'),id);
 assert.equal(req.retry,0);assert(req.timeoutMs<=4000);assert.equal(req.signal,signal);
 assert(req.url.startsWith('https://'));
 return options.fetch?options.fetch(req,signal):text(req.responseType==='bytes'?ts:media,req.url);
 }}};
 try{const result=await init(hg).media.resolvePlayback({episodeId:id,mediaId:id,playlistId:'main'},{signal});assert(!expected,'expected '+expected);assert.equal(result.streams[0].url,options.expectedUrl||options.stream||base+'index.m3u8');assert.equal(result.streams[0].format,'hls');}
 catch(e){if(!expected)throw e;if(expected!=='unknown')assert.equal(e.code,expected);if(options.identity)assert.equal(e,options.identity);if(options.message)assert.match(e.message,options.message);}
 count++;console.log('PASS',name);
}
await run('media playlist + first segment');
await run('master + relative media playlist + first segment',{fetch:req=>text(req.url.endsWith('index.m3u8')?'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nlow/list.m3u8\n':req.url.endsWith('list.m3u8')?media:ts,req.url)});
await run('AES-128 key + first segment',{fetch:req=>text(req.url.endsWith('index.m3u8')?'#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:6,\nfirst.ts\n':req.url.endsWith('key.bin')?new Uint8Array(16):ts,req.url)});
for(const stage of ['清单','密钥','首片'])await run('NETWORK stage '+stage,{message:new RegExp('media.invalid.*'+stage),fetch:req=>{
 if(stage==='清单'||(stage==='密钥'&&req.url.endsWith('key.bin'))||(stage==='首片'&&req.url.endsWith('first.ts')))throw new PluginError('NETWORK','generic host error');
 if(req.url.endsWith('key.bin'))return text(new Uint8Array(16),req.url);
 return text('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:6,\nfirst.ts\n',req.url);
}},'NETWORK');
await run('TIMEOUT preserved',{message:/清单请求超时/,fetch(){throw new PluginError('TIMEOUT','timeout');}},'TIMEOUT');
for(const code of ['CANCELLED','AUTH_REQUIRED','AUTH_INVALID','AUTH_EXPIRED','CONTENT_LOCKED','RATE_LIMITED','INTERACTION_REQUIRED','INTERNAL']){const e=new PluginError(code,'original');await run('preserve '+code,{identity:e,fetch(){throw e;}},code);}
const unknown=new TypeError('unknown');await run('preserve unknown exception',{identity:unknown,fetch(){throw unknown;}},'unknown');
await run('abort during failed fetch wins over NETWORK',{fetch(req,signal){signal.aborted=true;throw new PluginError('NETWORK','cancelled transport');}},'CANCELLED');
for(const status of [401,429,403])await run('HTTP '+status,{fetch:req=>text('',req.url,status)},status===401?'AUTH_REQUIRED':status===429?'RATE_LIMITED':'UPSTREAM_ERROR');
await run('200 HTML manifest is not a stream',{fetch:req=>text('<!doctype html><title>parked</title>',req.url)},'UPSTREAM_CHANGED');
await run('200 HTML first segment is not media',{fetch:req=>text(req.responseType==='bytes'?new Uint8Array(Buffer.from('<html>parked</html>')):media,req.url)},'UPSTREAM_CHANGED');
await run('empty first segment rejected',{fetch:req=>text(req.responseType==='bytes'?new Uint8Array():media,req.url)},'UPSTREAM_CHANGED');
await run('invalid AES key rejected',{fetch:req=>text(req.url.endsWith('index.m3u8')?'#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\nfirst.ts\n':new Uint8Array(10),req.url)},'UPSTREAM_CHANGED');
await run('unsupported key method preserved',{fetch:req=>text('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="key.bin"\nfirst.ts\n',req.url)},'UNSUPPORTED');
await run('no HTTP source downgrade',{stream:'http://media.invalid/test/index.m3u8'},'NETWORK');assert.equal(calls.length,1);
await run('no HTTP redirect accepted',{fetch:req=>text(media,'http://media.invalid/test/index.m3u8')},'NETWORK');
await run('query secrets excluded from diagnostic',{stream:base+'index.m3u8?token=DO_NOT_LEAK',fetch(){throw new PluginError('NETWORK','DO_NOT_LEAK');},message:/CDN（media.invalid）清单连接失败/},'NETWORK');
await run('retain historical t33 preferred candidate',{stream:'https://t27.cdn2020.com/test/index.m3u8',expectedUrl:'https://t33.cdn2020.com/test/index.m3u8'});assert.equal(calls[1].url,'https://t33.cdn2020.com/test/index.m3u8');
await run('fallback from t33 NETWORK to original node',{stream:'https://t27.cdn2020.com/test/index.m3u8',fetch:req=>{if(req.url.includes('t33.'))throw new PluginError('NETWORK','failed preferred');return text(req.responseType==='bytes'?ts:media,req.url);}});assert.equal(calls[2].url,'https://t27.cdn2020.com/test/index.m3u8');
await run('do not map unrelated v8 CDN into t33',{stream:'https://v8.lj20250710new.com/20251016/euOH5dVI/index.m3u8'});assert.equal(calls[1].url,'https://v8.lj20250710new.com/20251016/euOH5dVI/index.m3u8');
const locked=new PluginError('AUTH_REQUIRED','original auth');await run('do not swallow auth on preferred node',{stream:'https://t27.cdn2020.com/test/index.m3u8',identity:locked,fetch(){throw locked;}},'AUTH_REQUIRED');assert.equal(calls.length,2);
let timerYields=0;const originalTimer=globalThis.setTimeout;globalThis.setTimeout=(f,ms)=>{timerYields++;return originalTimer(f,ms);};
await run('long playlist yields to host',{fetch:req=>text(req.responseType==='bytes'?ts:'#EXTM3U\n'+('# comment\n'.repeat(4096))+media.slice(8),req.url)});globalThis.setTimeout=originalTimer;assert(timerYields>=32);
assert.match(meta.version,/^\d+\.\d+\.\d+$/);console.log('TOTAL',count,'passed; plugin',meta.version,'all requests mocked');
