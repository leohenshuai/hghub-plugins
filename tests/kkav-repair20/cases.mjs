export async function runCases(factory, parseHTML) {
  let passed=0;
  function check(v,m){if(!v)throw Error(m);passed++;}
  class PluginError extends Error{constructor(code,message,options={}){super(message);this.code=code;this.details=options.details;}}
  const BASE='https://www.25uwds.com';
  const entry="<script>eval(decodeURIComponent('url2%2Epush%28%2225uwds%2Ecom%22%29%3B'))</script>";
  const redirect='<meta http-equiv="refresh" content="0;url=/index.htm">';
  const card=(route='play1',id='101',title='Neutral title')=>`<div class="cell video-listing avdata ex1"><a href="/htm/${route}/${id}.htm"></a><h4 class="av_data_title"><script>document.write('<a>'+decodeURIComponent("${encodeURIComponent(title)}".replace(/\\+/g,'%20'))+'</a>');</script></h4><span class="duration_format">01:02</span></div>`;
  const home=`<section class="section-content"><div class="container-header"><div class="t">Latest</div></div>${card()}${card('play2','101','Other namespace')}</section>`;
  const menu='const menucontent = `<dl><a href="/htms/list1/1.htm">Group A</a><a href="/htms/list2/1.htm">Group B</a><a href="/htms/list1/1.htm">Duplicate</a><a href="https://other.invalid/htms/list3/1.htm">External</a></dl>`; document.write(menucontent);';
  const list=(page=1,total=2)=>`<section class="section-content">${card()}${card()}<nav class="pagination" data-page="${page}" data-total-page="${total}"><a class="active" href="/htms/list1/${page}.htm">Current</a>${page<total?`<a href="/htms/list1/${page+1}.htm">Next</a>`:''}</nav></section>`;
  const detail='<video id="my-player"></video><script>document.title=decodeURIComponent("Neutral%20detail".replace(/\\+/g,"%20"))+sitename;</script>';
  function host(options={}){
    const store=new Map(options.cache?[['site:v2',options.cache]]:[]),calls=[];
    const hg={PluginError,html:{parse:parseHTML},storage:{get:async k=>store.get(k),set:async(k,v)=>store.set(k,v),delete:async k=>store.delete(k)},http:{fetch:async req=>{
      calls.push(req);check(req.signal===ctx.signal,'signal propagated');check(req.timeoutMs>0&&req.timeoutMs<=17000,'bounded timeout');
      if(options.throwCode)throw new PluginError(options.throwCode,'injected');
      let data,status=200;
      if(req.url==='https://62mwxk.com/home.htm')data=entry;
      else if(req.url.endsWith('/api/movie/tags'))data=redirect;
      else if(req.url===BASE+'/home.htm')data=home;
      else if(req.url===BASE+'/js/menu.js')data=menu;
      else if(req.url===BASE+'/htms/list1/1.htm')data=list();
      else if(req.url===BASE+'/htms/list1/2.htm')data=list(2,2);
      else if(req.url===BASE+'/htm/play1/101.htm')data=detail;
      else if(req.url===BASE+'/list.jsp?s=neutral')data=home.replace('Latest','搜索：<script>decodeURIComponent("neutral")</script>').replace('</section>','<nav class="pagination"><a class="active" href="/list.jsp?s=neutral&page=1">1</a><a href="/list.jsp?s=neutral&page=2">2</a></nav></section>');
      else if(req.url===BASE+'/list.jsp?s=absent')data='<section class="section-content"><div class="container-header"><div class="t">搜索：<script>decodeURIComponent("absent")</script></div></div><div class="grid"></div><nav class="pagination"></nav></section>'+home;
      else throw Error('unexpected URL '+req.url);
      if(options.change){const x=options.change(req,{data,status});if(x){data=x.data;status=x.status;}}
      return {ok:status>=200&&status<300,status,data,url:req.url};
    }}};
    return {api:factory(hg),calls,store};
  }
  const ctx={signal:{aborted:false},deadline:Date.now()+20000};
  async function rejects(fn,code){try{await fn();throw Error('expected '+code);}catch(e){check(e.code===code,'expected '+code+' got '+e.code);}}
  const h=host();const hp=await h.api.home.getSections({},ctx);
  check(hp.items.length===1&&hp.items[0].items.length===2,'static homepage cards');
  check(hp.items[0].items[0].id==='html:play1:101','static ID separate from API');
  check(hp.items[0].items[1].id==='html:play2:101','play route included in identity');
  check(hp.items[0].items[0].title==='Neutral title','standard URI title decoded');
  check(hp.items[0].items[0].durationSec===62,'duration parsed');
  check(!hp.items[0].items[0].cover,'no invented or protected cover');
  check(h.store.get('site:v2').mode==='html','mode persisted');
  const cats=await h.api.catalog.getCategories({},ctx);check(cats.length===2&&cats[0].id==='html:list1','official static menu parsed and deduplicated');
  const first=await h.api.catalog.list({categoryId:'html:list1'},ctx);check(first.items.length===1&&first.next==='html:list1:2','duplicate cards removed with explicit page cursor');
  const reloaded=host({cache:h.store.get('site:v2')});const last=await reloaded.api.catalog.list({categoryId:'html:list1',cursor:first.next},ctx);check(last.next===null&&last.items.length===1,'cursor survives plugin recreation');
  const d=await h.api.media.getDetail({id:'html:play1:101'},ctx);check(d.id==='html:play1:101'&&d.title==='Neutral detail','static detail title and identity');check(d.playlists[0].episodes[0].locked,'playback is explicitly unadapted');
  check(h.api.media.matchUrl({url:BASE+'/htm/play2/101.htm'}).mediaId==='html:play2:101','static match URL identity');
  check(h.api.media.matchUrl({url:BASE+'/movie/101'}).mediaId==='101','legacy URL ID retained');
  const count=h.calls.length;await rejects(()=>h.api.media.getDetail({id:'101'},ctx),'UPSTREAM_CHANGED');check(h.calls.length===count,'never map legacy number to wrong HTML work');
  await rejects(()=>h.api.catalog.list({categoryId:'1'},ctx),'UPSTREAM_CHANGED');
  await rejects(()=>h.api.catalog.list({categoryId:'html:list1',cursor:'2'},ctx),'INVALID_ARGUMENT');
  await rejects(()=>h.api.catalog.list({categoryId:'html:list1',cursor:'html:list2:2'},ctx),'INVALID_ARGUMENT');
  await rejects(()=>h.api.media.resolvePlayback({mediaId:'html:play1:101',episodeId:'1'},ctx),'UNSUPPORTED');
  const hit=await h.api.search.search({query:'neutral'},ctx);
  check(hit.items.length===2&&hit.next==='html:search:2:neutral','search results and pager');
  const none=await h.api.search.search({query:'absent'},ctx);
  check(none.items.length===0&&none.next===null,'unrelated recommendations excluded');
  await rejects(()=>h.api.search.search({query:'absent',cursor:hit.next},ctx),'INVALID_ARGUMENT');
  for(const [status,code] of [[401,'AUTH_REQUIRED'],[402,'CONTENT_LOCKED'],[403,'INTERACTION_REQUIRED'],[429,'RATE_LIMITED'],[503,'UPSTREAM_ERROR']]){
    const x=host({cache:h.store.get('site:v2'),change:req=>req.url.endsWith('/1.htm')?{status,data:'neutral'}:null});
    await rejects(()=>x.api.catalog.list({categoryId:'html:list1'},ctx),code);check(x.calls.length===1,'terminal HTTP no alternate origin');
  }
  for(const html of ['<input type="password">','<div id="age-gate"></div>','<div class="h-captcha"></div>']){
    const x=host({cache:h.store.get('site:v2'),change:()=>({status:200,data:html})});await rejects(()=>x.api.home.getSections({},ctx),html.includes('password')?'AUTH_REQUIRED':'INTERACTION_REQUIRED');check(x.calls.length===1,'DOM gate not bypassed');
  }
  const broken=host({cache:h.store.get('site:v2'),change:()=>({status:200,data:redirect})});await rejects(()=>broken.api.home.getSections({},ctx),'UPSTREAM_CHANGED');
  const noNext=host({cache:h.store.get('site:v2'),change:()=>({status:200,data:list().replace(/<a href="\/htms\/list1\/2.htm">Next<\/a>/,'')})});await rejects(()=>noNext.api.catalog.list({categoryId:'html:list1'},ctx),'UPSTREAM_CHANGED');
  const badPage=host({cache:h.store.get('site:v2'),change:()=>({status:200,data:list(2,2)})});await rejects(()=>badPage.api.catalog.list({categoryId:'html:list1'},ctx),'UPSTREAM_CHANGED');
  const cancel=host();await rejects(()=>cancel.api.home.getSections({}, {signal:{aborted:true}}),'CANCELLED');check(cancel.calls.length===0,'cancel before fetch');
  const expired=host();await rejects(()=>expired.api.home.getSections({}, {signal:ctx.signal,deadline:Date.now()-1}),'TIMEOUT');check(expired.calls.length===0,'deadline before fetch');
  for(const code of ['NETWORK','TIMEOUT','INTERACTION_REQUIRED']){const x=host({cache:h.store.get('site:v2'),throwCode:code});await rejects(()=>x.api.home.getSections({},ctx),code);check(x.calls.length===1,'error unchanged');}
  for (const [status,code] of [[401,'AUTH_REQUIRED'],[402,'CONTENT_LOCKED'],[403,'INTERACTION_REQUIRED'],[429,'RATE_LIMITED']]) {
    const x=host({change:req=>req.url.endsWith('/api/movie/tags')?{status,data:'neutral'}:null});
    await rejects(()=>x.api.home.getSections({},ctx),code);check(x.calls.length===2,'discovery terminal status never falls back');
  }
  const unknown=host({cache:h.store.get('site:v2'),throwCode:'INTERNAL'});await rejects(()=>unknown.api.home.getSections({},ctx),'INTERNAL');
  await rejects(()=>h.api.catalog.list({categoryId:'html:list1',cursor:'html:list1:9007199254740993'},ctx),'INVALID_ARGUMENT');
  const external=host({cache:h.store.get('site:v2'),change:()=>({status:200,data:list().replace('/htms/list1/2.htm','https://other.invalid/htms/list1/2.htm')})});await rejects(()=>external.api.catalog.list({categoryId:'html:list1'},ctx),'UPSTREAM_CHANGED');
  console.log(passed+' static actual-plugin assertions passed');
}
