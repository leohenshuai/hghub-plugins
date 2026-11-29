// Run from repo root: qjs -m tests/91porn-login/auth-qjs.js
import * as std from 'std';
const text=std.loadFile((std.getenv('HGHUB_PLUGIN_DIR')||'plugins')+'/91porn.js');if(!text)throw Error('missing plugin');
const factory=new Function(text.replace('export const meta =','const meta =').replace('export default function (hg)','function factory(hg)')+';return factory;')();
globalThis.URL=class{constructor(value,base){value=String(value);if(!/^https?:\/\//.test(value)){if(!base)throw Error('relative URL');const b=String(base).match(/^(https?:\/\/[^/]+)(\/[^?#]*)?/);value=b[1]+(value.startsWith('/')?value:(b[2]||'/').replace(/[^/]*$/,'')+value);}const m=value.match(/^(https?:\/\/([^/]+))([^?#]*)(\?[^#]*)?/);if(!m)throw Error('URL');this.origin=m[1];this.hostname=m[2];this.pathname=m[3]||'/';this.search=m[4]||'';this.href=value;}};
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const MAIN='https://91porn.com',MIRROR='https://sp2026.com',KEY='91porn:accountOrigin:v1',ctx={signal:{aborted:false}};
let checks=0;function check(ok,msg){if(!ok)throw Error(msg);checks++;}
function host(saved,logged,unsupported){
 const store=new Map(saved?[[KEY,saved]]:[]),calls=[],web=[],cleared=[];
 const hg={PluginError,env:{features:unsupported?[]:['webview']},endpoint:{current:{url:MAIN}},log:{info(){}},storage:{get:async k=>store.get(k),set:async(k,v)=>{store.set(k,v)},delete:async k=>{store.delete(k)}},cookies:{clear:async q=>{cleared.push(q.url)}},
 html:{parse:html=>{const links=[...html.matchAll(/href="([^"]+)"/g)].map(m=>({attr:()=>m[1]}));return {select:()=>links,first:()=>null};}},
 webview:{open:async p=>{web.push(p);logged=new URL(p.url).origin;return {finalUrl:logged+'/index.php'};}},
 http:{fetch:async req=>{calls.push(req);return {ok:true,status:200,url:req.url,data:new URL(req.url).origin===logged?'<a href="logout.php">退出</a>':'<a href="login.php">登录</a>'};}}};
 return {api:factory(hg),store,calls,web,cleared};
}
const guest=host();check((await guest.api.auth.getProfile({},ctx))===null,'guest profile');check(guest.calls.length===0,'no unnecessary GET');
const h=host();const result=await h.api.auth.submit({methodId:'web-mirror'},ctx);check(result.status==='ok','auth status');check(h.store.get(KEY)===MIRROR,'saved exact account origin');check(h.web[0].doneWhen.urlPrefix===MIRROR+'/index.php','not cookie-only completion');check(h.calls[0].credentials==='include','use session jar');check(!h.calls[0].headers.Cookie,'no override Cookie');
const p=await h.api.auth.getProfile({},ctx);check(p.id===MIRROR,'profile restored');
await h.api.auth.logout({},ctx);check(!h.store.has(KEY),'logout clears metadata');check(h.cleared.length===2,'logout clears both site jars');
const old=host(null,null,true);try{await old.api.auth.submit({methodId:'web-mirror'},ctx);throw Error('should reject');}catch(e){check(e.code==='UNSUPPORTED','old host requires update');}
console.log(checks+' QuickJS login contract checks passed (no real account)');
