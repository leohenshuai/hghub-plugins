import fs from 'node:fs/promises';import assert from 'node:assert/strict';
const source=await fs.readFile(new URL('../../plugins/91porn.js',import.meta.url),'utf8');
const factory=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const variants=[
 '<b>New videos are for logged-in members only. Please <a href=login.php>log in</a> or <a href=signup.php>register for free</a> to watch. Guests can watch videos older than 3 days.</b>',
 '<b>最新视频仅限登录用户观看。游客可以观看 3 天前的视频。</b>',
 '<b>最新影片僅限登入用戶觀看。遊客可以觀看 3 天前的影片。</b>',
 '<b>NEW VIDEOS ARE FOR LOGGED IN MEMBERS ONLY.</b>',
];
let count=0;
for(const saved of [false,true])for(const notice of variants){
 const calls=[];const hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},storage:{get:async()=>saved?'https://sp2026.com':null},http:{fetch:async r=>{calls.push(r);return {ok:true,status:200,data:'<title>fixture</title><div id="player_one">'+notice+'</div>'};}}};
 const api=factory(hg),id='a95d42ea6405dcc1cbc6';
 const d=await api.media.getDetail({id},{});assert.equal(d.playlists[0].episodes[0].locked,true);
 await assert.rejects(api.media.resolvePlayback({episodeId:id},{}),e=>e.code===(saved?'AUTH_EXPIRED':'AUTH_REQUIRED'));
 assert.equal(calls.length,2,'do not send signing or CDN requests when visible page restricts access');count++;
}
for(const hidden of ['<script>const template="New videos are for logged-in members only";</script>','<!--New videos are for logged-in members only-->']){
 const hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},http:{fetch:async r=>r.responseType==='bytes'?{ok:true,status:206,data:new Uint8Array(16)}:{ok:true,status:200,data:'<title>public</title><div id="player_one"><source src="https://cdn.fixture.invalid/a.mp4"></div>'+hidden}}};
 const p=await factory(hg).media.resolvePlayback({episodeId:'public'},{});assert.equal(p.streams[0].url,'https://cdn.fixture.invalid/a.mp4');count++;
}
{
 const html='<b>Dieses Video ist nur für Mitglieder. <a href=login.php>Anmelden</a> oder <a href=signup.php>Registrieren</a>.</b>',hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},http:{fetch:async()=>({ok:true,status:200,data:html})}};
 await assert.rejects(factory(hg).media.resolvePlayback({episodeId:'x'},{}),e=>e.code==='AUTH_REQUIRED');count++;
}
{
 const html='<nav><a href=login.php>login</a></nav><title>public</title><div id="player_one"><source src="https://media.fixture.invalid/movie.mp4"></div><footer>'+('x'.repeat(1000))+'<a href=signup.php>join</a></footer>',hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},http:{fetch:async r=>r.responseType==='bytes'?{ok:true,status:206,data:new Uint8Array(16)}:{ok:true,status:200,data:html}}};
 const p=await factory(hg).media.resolvePlayback({episodeId:'x'},{});assert.equal(p.streams[0].url,'https://media.fixture.invalid/movie.mp4');count++;
}
if(process.env.CAPTURE_DIR){for(const name of ['91-321605287bd62219f122.html','91-a95d42ea6405dcc1cbc6.html','91-en.html']){const html=await fs.readFile(process.env.CAPTURE_DIR+'/'+name,'utf8');const hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},http:{fetch:async()=>({ok:true,status:200,data:html})}};await assert.rejects(factory(hg).media.resolvePlayback({episodeId:'a95d42ea6405dcc1cbc6'},{}),e=>e.code==='AUTH_REQUIRED');count++;}}
console.log(count+' multilingual restriction cases passed; actual user account not verified');
