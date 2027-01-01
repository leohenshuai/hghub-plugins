import assert from 'node:assert/strict';
import fs from 'node:fs';
async function load(id){return (await import('data:text/javascript;base64,'+fs.readFileSync('plugins/'+id+'.js').toString('base64'))).default}
class PluginError extends Error{constructor(code,message){super(message);this.code=code}}
const ctx={signal:new AbortController().signal};
for(const id of ['91porn','avtoday']){
 const factory=await load(id);
 for(const [status,data,code] of [[403,'Forbidden','INTERACTION_REQUIRED'],[200,'<title>Just a moment...</title>','INTERACTION_REQUIRED'],[403,'<i id="challenge-form">','INTERACTION_REQUIRED'],[429,'limit','RATE_LIMITED']]){
  const calls=[];const api=factory({PluginError,storage:{get:async()=>null,set:async()=>assert.fail()},http:{fetch:async req=>{calls.push(req);return {ok:status===200,status,data,url:req.url}}}});
  const op=id==='avtoday'?api.search.search({query:'test'},ctx):api.catalog.list({categoryId:'latest'},ctx);
  await assert.rejects(op,e=>e.code===code);assert.equal(calls.length,id==='91porn'&&code==='INTERACTION_REQUIRED'?2:1);
 }
}
const factory=await load('91porn');let opened=false;
const api=factory({PluginError,env:{features:['webview','webview.manual-completion']},storage:{get:async()=>null,set:async()=>assert.fail()},webview:{open:async req=>{opened=true;assert(req.doneWhen.manual);throw new PluginError('CANCELLED','cancel')}}});
await assert.rejects(api.auth.submit({methodId:'web-main'},ctx),{code:'CANCELLED'});assert(opened);
const av=await load('avtoday');const search=data=>av({PluginError,http:{fetch:async r=>({status:200,ok:true,url:r.url,data})}}).search.search({query:'zzqxv9137'},ctx);
assert.deepEqual(await search('<p>沒有符合搜尋的內容</p><div class="thumbnail">Recommended</div>'),{items:[],next:null});
console.log('PASS challenge stop, permission/limit, manual cancellation, empty recommendations');
