// No live account/password: execute the real plugin with an isolated host fixture.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const src=await fs.readFile(new URL('../../plugins/91porn.js',import.meta.url),'utf8');
const factory=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const KEY='91porn:accountOrigin:v1',MAIN='https://91porn.com',MIRROR='https://sp2026.com';
const ctx={signal:new AbortController().signal};
const publicPage='<title>public</title><div id="player_one"><source src="https://media.fixture.invalid/movie.mp4"></div>';
const guest='<a href="login.php">登录</a><a href="signup.php">注册</a>';
const signed='<nav><a href="logout.php">退出登录</a></nav>';
function parse(html){
 const anchors=[...html.replace(/<!--[\s\S]*?-->/g,'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)].map(m=>({attr:k=>k==='href'?m[1]:null}));
 return {select:selector=>{assert.equal(selector,'a[href*="logout.php"], a[href*="login.php"]');return anchors.filter(a=>/login\.php|logout\.php/.test(a.attr('href')));},first:selector=>selector==='form#loginForm'&&/\bid=["']loginForm["']/i.test(html)?{}:null};
}
function setup(opts={}){
 const store=new Map(Object.entries(opts.saved||{})),calls=[],cleared=[],web=[];
 let signedAt=opts.signedAt||'',forcePage=opts.forcePage;
 const hg={PluginError,env:{features:opts.unsupported?[]:['webview']},endpoint:{current:{url:opts.endpoint||MAIN}},settings:{get:()=>null},html:{parse},log:{info:()=>{}},
 storage:{get:async k=>store.get(k),set:async(k,v)=>{store.set(k,v);},delete:async k=>{store.delete(k);}},
 cookies:{clear:async q=>{cleared.push(q.url);if(opts.clearError===q.url)throw new PluginError('NETWORK','cleanup failed');}},
 webview:{open:async req=>{web.push(req);if(opts.cancel)throw new PluginError('CANCELLED','closed');signedAt=opts.webGuest?'':new URL(req.url).origin;return {finalUrl:new URL(req.url).origin+'/index.php'};}},
 http:{fetch:async req=>{calls.push(req);if(opts.fetch) return opts.fetch(req);
  if(req.responseType==='bytes')return {ok:true,status:206,data:new Uint8Array(16),url:req.url};
  if(req.url.endsWith('/logout.php')){if(opts.offlineLogout)throw new PluginError('NETWORK','offline');return {ok:true,status:200,data:guest,url:req.url};}
  if(req.url.includes('/view_video.php'))return {ok:true,status:200,data:publicPage,url:req.url};
  return {ok:true,status:200,data:forcePage??(new URL(req.url).origin===signedAt?signed:guest),url:opts.redirect||req.url};}}
 };
 return {api:factory(hg),calls,store,cleared,web,hg,setPage:p=>forcePage=p};
}
let n=0;async function test(name,fn){await fn();console.log('PASS',name);n++;}
await test('login methods expose both explicit HTTPS sites, not a password form',async()=>{const h=setup();const r=h.api.auth.getMethods({});assert.deepEqual(r.methods.map(x=>x.id),['web-mirror','web-main']);assert.ok(r.methods.every(x=>!x.form));assert.equal(r.registerUrl,MIRROR+'/signup.php');});
await test('new user profile is null without unnecessary network',async()=>{const h=setup();assert.equal(await h.api.auth.getProfile({},ctx),null);assert.equal(h.calls.length,0);});
await test('mirror login uses CAPTCHA webpage and full completion conditions',async()=>{
 const h=setup();const r=await h.api.auth.submit({methodId:'web-mirror',values:{}},ctx);
 assert.equal(r.status,'ok');assert.equal(h.store.get(KEY),MIRROR);
 assert.equal(h.web[0].url,MIRROR+'/login.php');assert.equal(h.web[0].doneWhen.urlPrefix,MIRROR+'/index.php');assert.deepEqual(h.web[0].doneWhen.cookieNames,['CLIPSHARE']);
 assert.equal(h.calls[0].credentials,'include');assert.ok(!('Cookie' in h.calls[0].headers));assert.equal(r.user.id,MIRROR);assert.ok(r.user.description.includes('sp2026.com'));
});
await test('main login uses independent origin',async()=>{const h=setup();await h.api.auth.submit({methodId:'web-main'},ctx);assert.equal(h.store.get(KEY),MAIN);assert.equal(h.web[0].url,MAIN+'/login.php');});
await test('CLIPSHARE completion alone never proves logged-in',async()=>{const h=setup({webGuest:true});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='AUTH_INVALID');assert.equal(h.store.has(KEY),false);});
await test('cancelled login preserves previous chosen account and makes no confirmation request',async()=>{const h=setup({saved:{[KEY]:MAIN},cancel:true});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='CANCELLED');assert.equal(h.store.get(KEY),MAIN);assert.equal(h.calls.length,0);assert.equal(h.cleared.length,0);});
await test('unsupported old host reports upgrade requirement, does not open Safari',async()=>{const h=setup({unsupported:true});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='UNSUPPORTED'&&e.message.includes('新版'));assert.equal(h.web.length,0);});
await test('unknown method rejected before opening any page',async()=>{const h=setup();await assert.rejects(h.api.auth.submit({methodId:'https://evil.invalid'},ctx),e=>e.code==='INVALID_ARGUMENT');assert.equal(h.web.length,0);});
await test('persisted account restored after plugin factory reload',async()=>{const h=setup({saved:{[KEY]:MIRROR},signedAt:MIRROR});const p=await h.api.auth.getProfile({},ctx);assert.equal(p.id,MIRROR);assert.ok(h.calls[0].url.startsWith(MIRROR));assert.equal(h.calls[0].credentials,'include');});
await test('unknown stored origin ignored, no secrets sent',async()=>{const h=setup({saved:{[KEY]:'https://evil.invalid'}});assert.equal(await h.api.auth.getProfile({},ctx),null);assert.equal(h.calls.length,0);});
await test('cross-origin account redirect rejected instead of importing that account',async()=>{const h=setup({redirect:'https://evil.invalid/index.php'});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='AUTH_INVALID');assert.equal(h.store.has(KEY),false);});
await test('fake logout text in comment is not signed-in',async()=>{const h=setup({forcePage:'<!--'+signed+'-->'+guest});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='AUTH_INVALID');});
await test('cross-site logout link is not signed-in evidence',async()=>{const h=setup({forcePage:'<a href="https://evil.invalid/logout.php">退出</a>'+guest});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='AUTH_INVALID');});
await test('unrecognised account page is an upstream error, not false login success',async()=>{const h=setup({forcePage:'<html>parking</html>'});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='UPSTREAM_CHANGED');assert.equal(h.store.has(KEY),false);});
await test('expired profile clears chosen account and prompts re-login',async()=>{const h=setup({saved:{[KEY]:MIRROR}});await assert.rejects(h.api.auth.getProfile({},ctx),e=>e.code==='AUTH_EXPIRED');assert.ok(!h.store.has(KEY));});
await test('transient network failure must not erase stored login',async()=>{const h=setup({saved:{[KEY]:MIRROR},fetch:()=>{throw new PluginError('NETWORK','down');}});await assert.rejects(h.api.auth.getProfile({},ctx),e=>e.code==='NETWORK');assert.equal(h.store.get(KEY),MIRROR);});
await test('restored login rebases work requests to account origin despite endpoint selection',async()=>{const h=setup({saved:{[KEY]:MIRROR},signedAt:MIRROR,endpoint:MAIN});const d=await h.api.media.getDetail({id:'abc'},ctx);assert.equal(d.id,'abc');assert.equal(h.calls[0].url,MIRROR+'/view_video.php?viewkey=abc');assert.equal(h.calls[0].credentials,'include');assert.ok(!('Cookie' in h.calls[0].headers));});
await test('authenticated request does not fall back into anonymous other mirror on failure',async()=>{const h=setup({saved:{[KEY]:MIRROR},fetch:async req=>({ok:false,status:503,data:'down',url:req.url})});await assert.rejects(h.api.media.getDetail({id:'abc'},ctx),e=>e.code==='UPSTREAM_ERROR');assert.equal(h.calls.length,1);assert.ok(h.calls.every(r=>new URL(r.url).origin===MIRROR));});
await test('guest request preserves explicit language cookie and omission',async()=>{const h=setup();await h.api.media.getDetail({id:'abc'},ctx);assert.equal(h.calls[0].credentials,'omit');assert.equal(h.calls[0].headers.Cookie,'language=cn_CN');});
await test('logout clears both scoped sites even when remote endpoint fails',async()=>{const h=setup({saved:{[KEY]:MIRROR},offlineLogout:true});await h.api.auth.logout({},ctx);assert.deepEqual(h.cleared,[MAIN+'/',MIRROR+'/']);assert.ok(!h.store.has(KEY));});
await test('local cleanup failure remains visible and attempts other origin',async()=>{const h=setup({saved:{[KEY]:MAIN},clearError:MAIN+'/'});await assert.rejects(h.api.auth.logout({},ctx),e=>e.code==='NETWORK');assert.deepEqual(h.cleared,[MAIN+'/',MIRROR+'/']);assert.ok(!h.store.has(KEY));});
await test('login values never sent to any HTTP request or storage',async()=>{const h=setup();await h.api.auth.submit({methodId:'web-mirror',values:{username:'private-user',password:'private-password'}},ctx);const all=JSON.stringify({calls:h.calls,storage:[...h.store]});assert.ok(!all.includes('private-user'));assert.ok(!all.includes('private-password'));});
await test('restored session reaches actual playback signing on the same origin without cookie override',async()=>{
 const h=setup({saved:{[KEY]:MIRROR},endpoint:MAIN,fetch:async req=>{
  if(req.method==='POST')return {ok:true,status:200,data:JSON.stringify({u:'https://media.fixture.invalid/authenticated.mp4'}),url:req.url};
  if(req.responseType==='bytes')return {ok:true,status:206,data:new Uint8Array(16),url:req.url};
  return {ok:true,status:200,data:publicPage+'<script>var vbG="challenge";var vbGT="time";</script>',url:req.url};
 }});
 const p=await h.api.media.resolvePlayback({episodeId:'abc'},ctx);assert.equal(p.streams[0].url,'https://media.fixture.invalid/authenticated.mp4');
 const post=h.calls.find(r=>r.method==='POST');assert.ok(post);assert.equal(post.url,MIRROR+'/vlk.php');assert.equal(post.headers.Referer,MIRROR+'/view_video.php?viewkey=abc');assert.equal(post.credentials,'include');assert.ok(!('Cookie' in post.headers));
 assert.ok(!('Cookie' in p.streams[0].headers),'never expose account cookies to CDN or player');
});
await test('guest mirror failover also updates signing Referer',async()=>{
 const h=setup({fetch:async req=>{
  if(req.url.startsWith(MAIN))return {ok:false,status:403,data:'blocked',url:req.url};
  if(req.method==='POST')return {ok:true,status:200,data:JSON.stringify({u:'https://media.fixture.invalid/public.mp4'}),url:req.url};
  if(req.responseType==='bytes')return {ok:true,status:206,data:new Uint8Array(16),url:req.url};
  return {ok:true,status:200,data:publicPage+'<script>var vbG="g";var vbGT="t";</script>',url:req.url};
 }});
 await h.api.media.resolvePlayback({episodeId:'abc'},ctx);const post=h.calls.find(r=>r.method==='POST');assert.equal(post.headers.Referer,MIRROR+'/view_video.php?viewkey=abc');assert.equal(post.credentials,'omit');
});
await test('late guest profile response cannot erase a newly completed login',async()=>{
 let release,started;const begun=new Promise(r=>started=r);let first=true;
 const h=setup({saved:{[KEY]:MAIN},fetch:req=>{if(first){first=false;started();return new Promise(r=>release=r);}return Promise.resolve({ok:true,status:200,data:signed,url:req.url});}});
 const old=h.api.auth.getProfile({},ctx);await begun;
 await h.api.auth.submit({methodId:'web-mirror'},ctx);
 release({ok:true,status:200,data:guest,url:MAIN+'/index.php'});
 await assert.rejects(old,e=>e.code==='CANCELLED');assert.equal(h.store.get(KEY),MIRROR);
});
await test('late signed profile cannot reappear after logout',async()=>{
 let release,started;const begun=new Promise(r=>started=r);let first=true;
 const h=setup({saved:{[KEY]:MIRROR},fetch:req=>{if(first){first=false;started();return new Promise(r=>release=r);}return Promise.resolve({ok:true,status:200,data:guest,url:req.url});}});
 const old=h.api.auth.getProfile({},ctx);await begun;await h.api.auth.logout({},ctx);
 release({ok:true,status:200,data:signed,url:MIRROR+'/index.php'});
 await assert.rejects(old,e=>e.code==='CANCELLED');assert.ok(!h.store.has(KEY));
});
await test('remaining login form rejects stale logout marker',async()=>{const h=setup({forcePage:signed+'<form id="loginForm"><input name="username"></form>'});await assert.rejects(h.api.auth.submit({methodId:'web-mirror'},ctx),e=>e.code==='AUTH_INVALID');assert.ok(!h.store.has(KEY));});
console.log(n+' 91porn login contract cases passed (mocked; not real account validation)');
