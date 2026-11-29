// Run from repository root: qjs -m tests/91porn-repair/restrictions-qjs.js
import * as std from 'std';
const root=std.getenv('HGHUB_PLUGIN_DIR')||'plugins';
const source=std.loadFile(root+'/91porn.js');
if(!source)throw Error('missing plugin');
const factory=new Function(source.replace('export const meta =','const meta =').replace('export default function (hg)','function factory(hg)')+'\nreturn factory;')();
globalThis.URL=class{constructor(value){const m=String(value).match(/^(https?:\/\/[^/]+)([^?]*)(\?.*)?$/);if(!m)throw Error('URL fixture');this.origin=m[1];this.pathname=m[2]||'/';this.search=m[3]||'';}};
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const restricted='<title>测试</title><div class="video-container">最新视频仅限登录用户观看，请<a href="login.php">登录</a>或免费注册后观看。游客可以观看 3 天前的视频。</div>';
const publicPage='<title>public</title><div id="player_one"><source src="https://cdn.fixture.invalid/correct.mp4"></div>';
let count=0;
function make(html){const calls=[];const hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},settings:{get:()=>null},log:{info(){}},http:{fetch:async r=>{calls.push(r);return {ok:true,status:r.responseType==='bytes'?206:200,data:r.responseType==='bytes'?new Uint8Array(10):html};}}};return {api:factory(hg),calls};}
function assert(v,m){if(!v)throw Error(m);count++;}
const ctx={signal:{aborted:false}};
const a=make(restricted);const d=await a.api.media.getDetail({id:'e478ba1b8e7a7b245b90'},ctx);assert(d.playlists[0].episodes[0].locked,'restricted detail');
try{await a.api.media.resolvePlayback({episodeId:d.id},ctx);throw Error('must reject');}catch(e){assert(e.code==='AUTH_REQUIRED','not auth');}
assert(a.calls.length===2,'no token or CDN request on restricted page');
const b=make(publicPage);const p=await b.api.media.resolvePlayback({episodeId:'1716989600'},ctx);assert(p.streams[0].url==='https://cdn.fixture.invalid/correct.mp4','public stream unchanged');
const c=make(publicPage+'<!--'+restricted+'-->');const cp=await c.api.media.resolvePlayback({episodeId:'1716989600'},ctx);assert(cp.streams.length===1,'comment false positive');
console.log(count+' QuickJS restriction cases passed');
