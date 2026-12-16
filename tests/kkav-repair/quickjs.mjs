// Executes actual plugin code in QuickJS; no network, no app build.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync}from'node:child_process';
const source=fs.readFileSync(new URL('../../plugins/mwxk62.js',import.meta.url),'utf8');
function packet(data){const nonce='qjs-fixture';const b=Buffer.from(JSON.stringify(data));let state=2166136261;for(const x of Buffer.from('Mumu2026#|'+nonce)){state^=x;state=Math.imul(state,16777619)>>>0;}state=state||2166136261;const out=Buffer.alloc(b.length);let r=0;for(let i=0;i<b.length;i++){if(!(i&3)){state=(state^((state<<13)>>>0))>>>0;state=(state^(state>>>17))>>>0;state=(state^((state<<5)>>>0))>>>0;r=state;}out[i]=b[i]^((r>>>(8*(i&3)))&255);}return {text:JSON.stringify({enc:3,n:nonce,d:out.toString('base64url')}),encoded:out.toString('base64url'),bytes:[...out]};}
const card={movieid:123,Topic:'中文测试',smallpic:'/cover/2026/test.jpg'};
const packets={tags:packet({code:0,data:[{category:'video',categoryShow:'分类',tags:[{id:26,name:'test'}]}]}),home:packet({code:0,data:[{tagid:26,tagname:'测试',movies:[card]}]}),list:packet({code:0,data:[card],total:30})};
const program=`const SOURCE=${JSON.stringify(source)};const PACKETS=${JSON.stringify(packets)};\n`+String.raw`
// Fixture shim: this suite only needs the pathname of an absolute HTTPS image base.
globalThis.URL=class{constructor(value){const m=String(value).match(/^https?:\/\/[^/?#]+([^?#]*)/);if(!m)throw Error('invalid URL');this.pathname=m[1]||'/';}};
const factory=new Function(SOURCE.replace('export const meta =','const meta =').replace('export default function (hg)','function factory(hg)')+';return factory;')();
const OLD='https://www.57hqky.com',NEW='https://www.53fuwk.com',ENTRY='https://62mwxk.com';
const redirect="<script>eval(decodeURIComponent('url2%2Epush%28%2253fuwk%2Ecom%22%29%3B'))</script>";
class PluginError extends Error{constructor(code,message,options={}){super(message);this.code=code;this.details=options.details;}}
let passed=0;function check(v,m){if(!v)throw Error(m);passed++;}
function host(terminal){const store=new Map([['site:v2',{url:OLD,at:Date.now()}],['cfg:v3',{tupath:'https://images.fixture.invalid/data'}]]),calls=[];
const hg={PluginError,codec:{utf8Encode:s=>{const b=unescape(encodeURIComponent(s));return new Uint8Array([...b].map(c=>c.charCodeAt(0)));},utf8Decode:b=>decodeURIComponent([...b].map(x=>'%'+x.toString(16).padStart(2,'0')).join('')),base64Decode:s=>{const p=Object.values(PACKETS).find(p=>p.encoded===s);if(!p)throw Error('fixture encoding');return new Uint8Array(p.bytes);}},
storage:{get:async k=>store.get(k),set:async(k,v)=>store.set(k,v),delete:async k=>store.delete(k)},
http:{fetch:async req=>{calls.push(req);if(terminal)throw new PluginError(terminal,'injected');let text;if(req.url.startsWith(OLD)||req.url.startsWith(ENTRY))text=redirect;else if(req.url.includes('/api/movie/tags'))text=PACKETS.tags.text;else if(req.url.includes('home_sections'))text=PACKETS.home.text;else if(req.url.includes('/api/movie/list'))text=PACKETS.list.text;else throw Error('unexpected request');return {ok:true,status:200,data:text,url:req.url};}}};return {api:factory(hg),store,calls};}
const ctx={signal:{aborted:false}},h=host();
const home=await h.api.home.getSections({},ctx);check(home.items[0].items[0].title==='中文测试','ENC3 UTF8 title');check(h.store.get('site:v2').url===NEW,'site cache updated');check(h.calls.filter(x=>x.url.startsWith(ENTRY)).length===1,'rediscovered once');
const n=h.calls.length;await h.api.home.getSections({},ctx);check(h.calls.length===n+1,'reuse recovered memory cache');
const list=await h.api.catalog.list({categoryId:'26'},ctx);check(list.items.length===1&&list.next==='2','category real response parsed');check(list.items[0].cover.transform.name==='datauri','image transform unchanged');
for(const code of ['CANCELLED','AUTH_REQUIRED','RATE_LIMITED']){const x=host(code);try{await x.api.home.getSections({},ctx);throw Error('must reject');}catch(e){check(e.code===code,'terminal code propagation');}check(x.calls.length===1,'no terminal retry');}
function discovery(probe){const calls=[];const writes=[];const api=factory({PluginError,storage:{get:async()=>undefined,set:async(...args)=>writes.push(args)},http:{fetch:async req=>{calls.push(req);if(req.url===ENTRY+'/home.htm')return {ok:true,status:200,data:redirect};return probe(req);}}});return {api,calls,writes};}
for(const method of ['home','catalog']){const x=discovery(()=>({ok:true,status:200,data:'<meta http-equiv="refresh" content="0;url=/index.htm">'}));try{if(method==='home')await x.api.home.getSections({},ctx);else await x.api.catalog.list({categoryId:'26'},ctx);throw Error('must reject');}catch(e){check(e.code==='UPSTREAM_CHANGED','reachable HTML classification');check(e.details.stage==='site-discovery','discovery error details');check(e.details.probes[0].shape==='invalid-json'&&e.details.probes[0].status===200,'sanitized probe shape');check(!JSON.stringify(e.details).includes('<meta'),'no body in diagnostics');}check(x.writes.length===0,'do not cache HTML');}
for(const code of ['NETWORK','TIMEOUT','INTERACTION_REQUIRED']){const x=discovery(()=>{throw new PluginError(code,'injected');});try{await x.api.home.getSections({},ctx);throw Error('must reject');}catch(e){check(e.code===code,'discovery preserves error meaning');}check(x.calls.length===(code==='INTERACTION_REQUIRED'?2:3),'bounded discovery attempts');}
const failed=discovery(()=>({ok:false,status:503,data:'fixture'}));try{await failed.api.home.getSections({},ctx);throw Error('must reject');}catch(e){check(e.code==='UPSTREAM_ERROR','HTTP error is not schema failure');check(e.details.probes[0].status===503,'HTTP status diagnostics');}
console.log(passed+' QuickJS actual-plugin recovery/discovery checks passed');
`;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kkav-recovery-qjs-'));const filename=path.join(dir,'test.mjs');fs.writeFileSync(filename,program);
const r=spawnSync('qjs',['-m',filename],{encoding:'utf8'});process.stdout.write(r.stdout||'');process.stderr.write(r.stderr||'');fs.rmSync(dir,{recursive:true,force:true});process.exit(r.status??1);
