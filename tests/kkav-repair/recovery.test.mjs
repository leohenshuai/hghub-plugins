import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const source=await fs.readFile(new URL('../../plugins/mwxk62.js',import.meta.url),'utf8');
const factory=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const OLD='https://www.57hqky.com',NEW='https://www.53fuwk.com',ENTRY='https://62mwxk.com';
const card={movieid:123,Topic:'test-title',smallpic:'/cover/2026/test.jpg',timesize:'60',h264m3u8url:'/fixture/index.m3u8'};
const groups=[{category:'video',categoryShow:'测试分类',tags:[{id:26,name:'分类26'}]}];
const home=[{tagid:26,tagname:'test',movies:[card]}];
const redirect='<html><script>eval(decodeURIComponent(\'url2%2Epush%28%2253fuwk%2Ecom%22%29%3B\'))</script></html>';
function encode(payload){const nonce='regression-nonce';const a=Buffer.from(JSON.stringify(payload));let state=2166136261;for(const b of Buffer.from('Mumu2026#|'+nonce)){state^=b;state=Math.imul(state,16777619)>>>0;}state=state||2166136261;const out=Buffer.alloc(a.length);let r=0;for(let i=0;i<a.length;i++){if((i&3)===0){state=(state^((state<<13)>>>0))>>>0;state=(state^(state>>>17))>>>0;state=(state^((state<<5)>>>0))>>>0;r=state;}out[i]=a[i]^((r>>>(8*(i&3)))&255);}return JSON.stringify({enc:3,alg:'XOR2',n:nonce,d:out.toString('base64url')});}
function setup(opts={}){
 const store=new Map([['site:v2',{url:opts.site||OLD,at:Date.now()}],['cfg:v3',{tupath:'https://images.fixture.invalid/data'}]]),calls=[];let last;
 const ctx={signal:new AbortController().signal};
 const hg={PluginError,log:{info(){}},codec:{base64Decode:s=>new Uint8Array(Buffer.from(s,'base64')),utf8Encode:s=>new Uint8Array(Buffer.from(s)),utf8Decode:b=>Buffer.from(b).toString('utf8')},
 storage:{get:async k=>store.get(k),set:async(k,v)=>store.set(k,v),delete:async k=>store.delete(k)},
 http:{fetch:async req=>{calls.push(req);assert.ok(req.timeoutMs>0&&req.timeoutMs<=20000);if(opts.fetch){const res=await opts.fetch(req,calls,ctx);if(res)return res;}
  const u=new URL(req.url);let data;
  if(u.origin===ENTRY)data=redirect;
  else if(u.origin===OLD&&(!opts.healthyOld))data=redirect;
  else if(u.pathname==='/api/movie/tags')data=encode({code:0,data:groups});
  else if(u.pathname==='/api/movie/home_sections')data=encode({code:0,data:home});
  else if(u.pathname==='/api/movie/list')data=encode({code:0,data:[card],total:30});
  else if(u.pathname==='/api/movie/123')data=encode({code:0,data:card});
  else if(u.pathname==='/api/movie/related')data=encode({code:0,data:[]});
  else throw Error('unexpected '+req.url);
  return {ok:true,status:200,data,url:req.url};
 }}};
 const api=factory(hg);return {api,calls,store,ctx};
}
let count=0;async function test(name,fn){await fn();console.log('PASS',name);count++;}
await test('cached old API200 HTML refreshes through official entry and decrypts home',async()=>{
 const h=setup();const r=await h.api.home.getSections({},h.ctx);assert.equal(r.items[0].items[0].id,'123');assert.equal(h.store.get('site:v2').url,NEW);
 const apiHosts=h.calls.filter(x=>x.url.includes('/api/')).map(x=>new URL(x.url).origin);assert.equal(apiHosts[0],OLD);assert.ok(apiHosts.slice(1).every(x=>x===NEW));assert.ok(h.calls.some(x=>x.url===ENTRY+'/home.htm'));
});
await test('new selected origin reused instead of stale in-memory siteAt',async()=>{const h=setup();await h.api.home.getSections({},h.ctx);const mark=h.calls.length;await h.api.home.getSections({},h.ctx);assert.equal(h.calls.length,mark+1);assert.ok(h.calls.at(-1).url.startsWith(NEW));});
await test('healthy old cache is not forcibly invalidated or sent to publisher',async()=>{const h=setup({healthyOld:true});await h.api.home.getSections({},h.ctx);assert.equal(h.calls.length,1);assert.ok(h.calls[0].url.startsWith(OLD));});
await test('fresh new site supports real category26 listing and pagination',async()=>{const h=setup({site:NEW});const r=await h.api.catalog.list({categoryId:'26',cursor:'1'},h.ctx);assert.equal(r.items[0].id,'123');assert.equal(r.next,'2');assert.ok(h.calls[0].url.includes('tagid=26'));});
await test('cover URL and transform survive discovery and content decoding',async()=>{const h=setup();const r=await h.api.catalog.list({categoryId:'26'},h.ctx);assert.equal(r.items[0].cover.url,'https://images.fixture.invalid/data/cover_64_2/2026/test.txt');assert.equal(r.items[0].cover.transform.name,'datauri');const jpeg=Buffer.from([255,216,255,217]);const out=h.api.transformResource({name:'datauri',data:Buffer.from('data:image\\jpg;base64,'+jpeg.toString('base64').replace(/\//g,'\\'))});assert.equal(out.contentType,'image/jpeg');assert.deepEqual(Array.from(out.data),Array.from(jpeg));});
await test('plain JSON code0 remains compatible alongside ENC3 envelope',async()=>{const h=setup({site:NEW,fetch:async req=>req.url.includes('home_sections')?{ok:true,status:200,data:JSON.stringify({code:0,data:home}),url:req.url}:null});assert.equal((await h.api.home.getSections({},h.ctx)).items.length,1);});
for(const code of ['NETWORK','TIMEOUT','UPSTREAM_ERROR'])await test(code+' triggers one real rediscovery',async()=>{let first=true;const h=setup({fetch:async req=>{if(first&&req.url.startsWith(OLD)){first=false;throw new PluginError(code,'injected');}}});assert.ok((await h.api.home.getSections({},h.ctx)).items.length);assert.equal(h.store.get('site:v2').url,NEW);});
for(const code of ['CANCELLED','AUTH_REQUIRED','AUTH_INVALID','AUTH_EXPIRED','CONTENT_LOCKED','RATE_LIMITED'])await test(code+' is not retried or turned into fake successful content',async()=>{const h=setup({fetch:()=>{throw new PluginError(code,'injected');}});await assert.rejects(h.api.home.getSections({},h.ctx),e=>e.code===code);assert.equal(h.calls.length,1);});
for(const [status,code]of [[401,'AUTH_REQUIRED'],[429,'RATE_LIMITED']])await test('HTTP '+status+' preserves terminal meaning',async()=>{const h=setup({fetch:async req=>({ok:false,status,data:'',url:req.url})});await assert.rejects(h.api.home.getSections({},h.ctx),e=>e.code===code);assert.equal(h.calls.length,1);});
await test('second malformed target response stops after exactly one rediscovery',async()=>{const h=setup({fetch:async req=>req.url.includes('home_sections')?{ok:true,status:200,data:'<html>still not API</html>',url:req.url}:null});await assert.rejects(h.api.home.getSections({},h.ctx),e=>e.code==='UPSTREAM_CHANGED');assert.equal(h.calls.filter(x=>x.url.includes('home_sections')).length,2);assert.equal(h.calls.filter(x=>x.url.includes('/home.htm')).length,1);});
await test('garbage encrypted payload is never passed off as valid listing',async()=>{const h=setup({fetch:async req=>req.url.includes('home_sections')?{ok:true,status:200,data:'{"enc":3,"n":"bad","d":"abcd"}',url:req.url}:null});await assert.rejects(h.api.home.getSections({},h.ctx),e=>e.code==='UPSTREAM_CHANGED');});
await test('category fallback does not swallow cancellation',async()=>{const h=setup({fetch:()=>{throw new PluginError('CANCELLED','stop');}});await assert.rejects(h.api.catalog.getCategories({},h.ctx),e=>e.code==='CANCELLED');});
await test('total retry budget uses remaining timeout and never starts a third target attempt',async()=>{
 const original=Date.now;let clock=100000;Date.now=()=>clock;
 try{let target=0;const h=setup({fetch:async req=>{
  if(req.url.includes('home_sections')){target++;if(target===1){clock+=12000;throw new PluginError('NETWORK','stale');}assert.ok(req.timeoutMs<=1500);clock+=req.timeoutMs;throw new PluginError('TIMEOUT','budget');}
  if(req.url.includes('/home.htm'))clock+=500;
  else if(req.url.includes('/api/movie/tags'))clock+=3000;
 }});await assert.rejects(h.api.home.getSections({},h.ctx),e=>e.code==='TIMEOUT');assert.equal(target,2);assert.equal(clock,117000);
 }finally{Date.now=original;}
});
console.log(count+' KKAV actual-plugin recovery cases passed (offline)');
