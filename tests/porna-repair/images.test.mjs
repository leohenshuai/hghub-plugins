import fs from'node:fs/promises';import assert from'node:assert/strict';import crypto from'node:crypto';
const source=await fs.readFile(new URL('../../plugins/porna91.js',import.meta.url),'utf8');const factory=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const key=Buffer.from('f5d965df75336270'),iv=Buffer.from('97b60394abc2fbe1');
const jpeg=Buffer.concat([Buffer.from([255,216,255,224]),Buffer.alloc(70,10)]),png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(70,20)]);
function encrypt(b){const e=crypto.createCipheriv('aes-128-cbc',key,iv);return Buffer.concat([e.update(b),e.final()]);}
let decryptCalls=0;
function host(script,opts={}){return {PluginError,codec:{base64Decode:x=>new Uint8Array(Buffer.from(x,'base64'))},crypto:{aesDecrypt:(params,b)=>{decryptCalls++;assert.equal(params.mode,'cbc');assert.equal(params.padding,'pkcs7');const d=crypto.createDecipheriv('aes-128-cbc',Buffer.from(params.key),Buffer.from(params.iv));return new Uint8Array(Buffer.concat([d.update(b),d.final()]));}},http:{fetch:async r=>({ok:true,status:200,data:'fixture'})},html:{parse:()=>({first:selector=>selector==='#mse'?{attr:k=>k==='data-video_title'?'fixture':null}:selector==='meta[property="og:image"]'?{attr:()=> 'https://expose.fixture.invalid/upload_01/bad.jpg'}:null,select:selector=>{assert.equal(selector,'script:not([src])');return script.map(s=>({text:()=>s}));}})}};}
let n=0;async function test(name,fn){await fn();console.log('PASS',name);n++;}
const realPoster='https://pic.qnlycc.cn/upload_01/xiao/20261125/2026112520052270800.jpeg?auth_key=fixture';
await test('real detail JSON poster preferred over empty social-share image',async()=>{const api=factory(host(['const _detail_ = '+JSON.stringify({id:459519,poster:realPoster})+';']));const d=await api.media.getDetail({id:'459519'},{});assert.equal(d.cover.url,realPoster);assert.equal(d.cover.transform.name,'cover-image');assert.equal(d.cover.headers.Referer,'https://91porna.com/');});
await test('other work ID cannot supply this work poster',async()=>{const api=factory(host(['const _detail_ = '+JSON.stringify({id:99,poster:realPoster})+';']));const d=await api.media.getDetail({id:'459519'},{});assert.match(d.cover.url,/expose.fixture/);});
await test('malformed JSON not executed, fallback remains available',async()=>{globalThis.__badEval=false;const api=factory(host(['const _detail_ = {id:459519,poster:(globalThis.__badEval=true)};']));const d=await api.media.getDetail({id:'459519'},{});assert.equal(globalThis.__badEval,false);assert.match(d.cover.url,/expose.fixture/);});
await test('HTTP poster cannot replace secure metadata fallback',async()=>{const api=factory(host(['const _detail_ = '+JSON.stringify({id:459519,poster:'http://bad.fixture/a'})+';']));const d=await api.media.getDetail({id:'459519'},{});assert.match(d.cover.url,/expose.fixture/);});
const api=factory(host([]));
for(const[k,b]of [['jpeg',jpeg],['png',png]]){
 await test('encrypted '+k+' decrypts with existing site key',()=>{const o=api.transformResource({name:'cover-image',data:new Uint8Array(encrypt(b))});assert.deepEqual(Buffer.from(o.data),b);assert.equal(o.contentType,'image/'+k);});
 await test('plain '+k+' is not AES-decrypted a second time',()=>{const before=decryptCalls;const o=api.transformResource({name:'cover-image',data:new Uint8Array(b)});assert.deepEqual(Buffer.from(o.data),b);assert.equal(decryptCalls,before);});
}
await test('empty body explicitly identified as cover problem before AES',()=>{const before=decryptCalls;assert.throws(()=>api.transformResource({name:'cover-image',data:new Uint8Array(0)}),e=>e.code==='UPSTREAM_ERROR'&&e.message.includes('封面'));assert.equal(decryptCalls,before);});
await test('nonblock HTML error body not passed into AES',()=>{const before=decryptCalls;assert.throws(()=>api.transformResource({name:'cover-image',data:Buffer.from('<html>denied</html>!')}),e=>e.code==='UPSTREAM_CHANGED');assert.equal(decryptCalls,before);});
await test('invalid block ciphertext rejected without exposing crypto internal error',()=>assert.throws(()=>api.transformResource({name:'cover-image',data:new Uint8Array(16)}),e=>e.code==='UPSTREAM_CHANGED'&&e.message.includes('封面解密失败')));
await test('encrypted non-image cannot be displayed as valid image',()=>assert.throws(()=>api.transformResource({name:'cover-image',data:new Uint8Array(encrypt(Buffer.from('<html>parking</html>')))}),e=>e.code==='UPSTREAM_CHANGED'&&e.message.includes('不是支持的图片')));
await test('unknown transforms remain unchanged',()=>{const data=new Uint8Array([1,2]);assert.equal(api.transformResource({name:'other',data}).data,data);});
console.log(n+' Porna cover-selection/crypto cases passed');
