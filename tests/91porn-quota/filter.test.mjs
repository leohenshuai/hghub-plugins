import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const src=await fs.readFile(new URL('../../plugins/91porn.js',import.meta.url),'utf8');
const factory=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
class PluginError extends Error {constructor(code,message){super(message);this.code=code;}}
const map=new Map(); let mode='missing', calls=0;
const link=id=>({parent:()=>null,attr:k=>k==='href'?'view_video.php?viewkey='+id:k==='title'?id:'',first:s=>s==='img'?{attr:()=>''}:null});
const hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},storage:{get:async k=>map.get(k),set:async(k,v)=>map.set(k,v)},html:{parse:()=>({select:()=>[link('bad'),link('good')]})},http:{fetch:async r=>{
 calls++;
 if(r.url.includes('view_video.php')) {
  if(mode==='network') throw new PluginError('NETWORK','offline');
  if(mode==='missing') return {ok:false,status:404,data:''};
  if(r.responseType==='bytes') return {ok:true,status:206,data:new Uint8Array(16)};
  return {ok:true,status:200,data:'<div id="player_one"><source src="https://cdn.invalid/a.mp4"></div>'};
 }
 return {ok:true,status:200,data:'<div class="pagingnav"><a href="?page=2">next</a></div>'};
}}};
let api=factory(hg);
assert.equal((await api.catalog.list({},{})).items.length,2);
await assert.rejects(api.media.resolvePlayback({episodeId:'bad'},{}),e=>e.code==='NOT_FOUND');
const before=calls;
assert.deepEqual((await api.catalog.list({},{})).items.map(x=>x.id),['good']);
assert.equal(calls-before,1,'filter must not probe playback');
assert.deepEqual((await api.search.search({query:'x'},{})).items.map(x=>x.id),['good']);
assert.ok((await api.home.getSections({},{})).items.every(x=>x.items.every(v=>v.id!=='bad')));
api=factory(hg);
assert.deepEqual((await api.catalog.list({},{})).items.map(x=>x.id),['good'],'persist after reload');
mode='network';
await assert.rejects(api.media.resolvePlayback({episodeId:'good'},{}));
assert.deepEqual((await api.catalog.list({},{})).items.map(x=>x.id),['good'],'network does not hide');
mode='play';
await api.media.resolvePlayback({episodeId:'bad'},{});
assert.equal((await api.catalog.list({},{})).items.length,2,'successful reparse clears hidden record');
mode='missing'; map.delete('91porn:urlcache:v1');
await assert.rejects(api.media.resolvePlayback({episodeId:'bad'},{}));
await assert.rejects(api.media.resolvePlayback({episodeId:'good2'},{}));
const state=map.get('91porn:hidden:v1');
state['https://sp2026.com|guest|good']={code:'NOT_FOUND',until:Date.now()+10000};
api=factory(hg);
const empty=await api.catalog.list({},{});
assert.equal(empty.items.length,0);assert.equal(empty.next,'2','empty filtered page preserves next');
Object.values(state).forEach(x=>x.until=0);
api=factory(hg);
assert.equal((await api.catalog.list({},{})).items.length,2,'expiry restores resources');
console.log('PASS filtering: catalog/search/home, persistence, no probes, network exclusion, success recovery, pagination, expiry (mock fixtures)');
