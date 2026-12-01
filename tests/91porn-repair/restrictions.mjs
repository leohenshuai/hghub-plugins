import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const file = new URL('../../plugins/91porn.js', import.meta.url);
const source=await fs.readFile(file,'utf8');
const factory=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
let passed=0;
function make(page,extra){const calls=[];const hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},settings:{get:()=>null},log:{info(){}},http:{fetch:async r=>{calls.push(r);if(r.method==='POST'){if(extra)throw new PluginError(extra,'stop');return {ok:true,status:200,data:JSON.stringify({u:'https://cdn.fixture.invalid/correct.mp4'})};}if(r.responseType==='bytes')return {ok:true,status:206,data:new Uint8Array([0,0,0,20,102,116,121,112])};return {ok:true,status:200,data:page};}}};return {api:factory(hg),calls};}
const ctx={signal:new AbortController().signal};
const restricted='<title>测试作品 - 91porn</title><div class="video-container"><b>最新视频仅限登录用户观看，请<a href=login.php>登录</a>或<a href=signup.php>免费注册</a>后观看。游客可以观看 3 天前的视频。</b></div>';
const success='<title>public</title><div id="player_one"><source src="https://cdn.fixture.invalid/correct.mp4"></div>';
async function test(name,f){await f();console.log('PASS',name);passed++;}
await test('restricted detail marked locked with understandable reason',async()=>{const {api}=make(restricted);const d=await api.media.getDetail({id:'e478ba1b8e7a7b245b90'},ctx);assert.equal(d.playlists[0].episodes[0].locked,true);assert.match(d.playlists[0].episodes[0].lockReason,/游客/);});
await test('restricted playback AUTH_REQUIRED not UPSTREAM_CHANGED; no token/CDN requests',async()=>{const {api,calls}=make(restricted);await assert.rejects(api.media.resolvePlayback({mediaId:'e478ba1b8e7a7b245b90',episodeId:'e478ba1b8e7a7b245b90'},ctx),e=>e.code==='AUTH_REQUIRED');assert.equal(calls.length,1);});
await test('public content retains direct stream',async()=>{const {api}=make(success);const d=await api.media.getDetail({id:'1716989600'},ctx);assert.ok(!d.playlists[0].episodes[0].locked);const p=await api.media.resolvePlayback({mediaId:d.id,episodeId:d.id},ctx);assert.equal(p.streams[0].url,'https://cdn.fixture.invalid/correct.mp4');});
await test('comments do not lock public content',async()=>{const {api}=make(success+'<!--'+restricted+'-->');const p=await api.media.resolvePlayback({episodeId:'1716989600'},ctx);assert.ok(p.streams.length);});
await test('script template does not lock public content',async()=>{const {api}=make(success+'<script>const text="最新视频仅限登录用户观看";</script>');const p=await api.media.resolvePlayback({episodeId:'1716989600'},ctx);assert.ok(p.streams.length);});
await test('style text does not lock public content',async()=>{const {api}=make(success+'<style>.notice:before{content:"游客可以观看 3 天前的视频"}</style>');const p=await api.media.resolvePlayback({episodeId:'1716989600'},ctx);assert.ok(p.streams.length);});
await test('vlk cancellation cannot silently fall back to decoy source',async()=>{const {api}=make(success+'<script>var vbG="g";var vbGT="t";</script>','CANCELLED');await assert.rejects(api.media.resolvePlayback({episodeId:'1716989600'},ctx),e=>e.code==='CANCELLED');});
await test('deleted page keeps NOT_FOUND',async()=>{const {api}=make('<title>deleted</title>');await assert.rejects(api.media.resolvePlayback({episodeId:'deleted'},ctx),e=>e.code==='NOT_FOUND');});
await test('200 page without player is not proof of deletion',async()=>{const {api}=make('<title>91porn</title><script>const p = "player_one";</script>');await assert.rejects(api.media.resolvePlayback({episodeId:'abc'},ctx),e=>e.code==='UPSTREAM_CHANGED'&&e.message.includes('页面未提供播放器标签')&&e.message.includes('sp2026.com'));});
await test('nearby links in distinct blocks do not gate playback',async()=>{const {api}=make(success+'<b><a href=login.php>Login</a></b><a href=signup.php>Register</a>');const p=await api.media.resolvePlayback({episodeId:'abc'},ctx);assert.ok(p.streams.length);});
await test('login form takes precedence over missing player',async()=>{const {api}=make('<title>91porn</title><form id="loginForm"></form>');await assert.rejects(api.media.resolvePlayback({episodeId:'abc'},ctx),e=>e.code==='AUTH_REQUIRED');});
if(process.env.RESTRICTED_91_HTML){await test('captured report page correctly marked login-required',async()=>{const raw=await fs.readFile(process.env.RESTRICTED_91_HTML,'utf8');const {api}=make(raw);await assert.rejects(api.media.resolvePlayback({episodeId:'e478ba1b8e7a7b245b90'},ctx),e=>e.code==='AUTH_REQUIRED');});}
console.log(passed+' cases passed');
