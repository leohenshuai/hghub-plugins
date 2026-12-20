// Replays bounded technical HTML already obtained anonymously; never fetches assets/media.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { parseHTML } from './html-shim.mjs';
const source=await fs.readFile(new URL('../../plugins/mwxk62.js',import.meta.url),'utf8');
const factory=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
const paths=['/home.htm','/js/menu.js','/htms/list1/1.htm','/htm/play1/273604.htm','/htms/list1/2.htm'];
const files=['/tmp/kkav20-home.html','/tmp/kkav20-menu.js','/tmp/kkav20-list.html','/tmp/kkav20-detail.html','/tmp/kkav20-list2.html'];
const pages=new Map(await Promise.all(paths.map(async(p,i)=>[p,await fs.readFile(files[i],'utf8')])));
const calls=[];const ctx={signal:new AbortController().signal,deadline:Date.now()+20000};
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const hg={PluginError,html:{parse:parseHTML},storage:{get:async k=>k==='site:v2'?{url:'https://www.25uwds.com',at:Date.now(),mode:'html'}:undefined,set:async()=>{}},http:{fetch:async req=>{const p=new URL(req.url).pathname;assert.ok(pages.has(p),'unexpected resource');calls.push(p);return{data:pages.get(p),ok:true,status:200,url:req.url};}}};
const api=factory(hg);const t=performance.now();
const home=await api.home.getSections({},ctx),cats=await api.catalog.getCategories({},ctx),list=await api.catalog.list({categoryId:'html:list1'},ctx),detail=await api.media.getDetail({id:list.items[0].id},ctx);
assert.equal(home.items.length,3);assert.ok(home.items.every(x=>x.items.length>0));assert.equal(cats.length,23);assert.equal(list.items.length,30);assert.equal(list.next,'html:list1:2');assert.equal(detail.id,list.items[0].id);assert.equal(detail.title,list.items[0].title);assert.ok(detail.playlists[0].episodes[0].locked);
const second=await factory(hg).catalog.list({categoryId:'html:list1',cursor:list.next},ctx);
assert.equal(second.items.length,30);assert.equal(second.next,'html:list1:3');assert.ok(second.items.every(x=>!list.items.some(y=>x.id===y.id)));
console.log(JSON.stringify({source:'anonymous cached HTML, actual plugin, test-only HTML bridge',sections:home.items.length,sectionCardCounts:home.items.map(x=>x.items.length),categories:cats.length,listCards:list.items.length,secondPageCards:second.items.length,secondPageNext:second.next,pagesDisjoint:true,next:list.next,detailIdentityMatched:true,detailTitleMatched:true,playbackExplicitlyLocked:true,elapsedNodeMs:Math.round(performance.now()-t),requests:calls,mediaOrImageRequests:0}));
