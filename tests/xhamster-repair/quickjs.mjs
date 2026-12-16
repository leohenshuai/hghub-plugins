import * as std from 'std';
async function main() {
const sourcePath = scriptArgs[1] || 'plugins/xhamster.js';
const source = std.loadFile(sourcePath);
const vectors = JSON.parse(std.loadFile('tests/xhamster-repair/vectors.json'));
const module = new Function(source.replace('export const meta', 'const meta').replace('export default function', 'function factory') + ';return {factory,decode:xhDecodeUrl,prng:xhPrng};')();
let checks = 0, maxSyncMs = 0;
function check(value, label) { if (!value) throw Error(label); checks++; }
class PluginError extends Error { constructor(code, message) { super(message); this.code = code; } }
const ctx = {signal: {aborted: false}};
function host(body, status = 200) {
  const calls = [];
  const api = module.factory({PluginError, http: {fetch: async req => {
    calls.push(req);
    // Never connect to any network, including media. Only the page is provided.
    check(calls.length === 1, 'unexpected request after page');
    return {ok: status >= 200 && status < 300, status, data: body, url: req.url};
  }}});
  return {api, calls};
}
function page(sources) { return '<script>window.xplayerSettings = ' + JSON.stringify({sources}) + ';</script>'; }
const params = {mediaId:'/videos/neutral', episodeId:'/videos/neutral', reason:'play', codecs:['h264']};
for (const v of vectors) {
  check(module.decode(v.encoded) === v.expected, 'current algorithm ' + v.algo);
  const mutated = (v.encoded[0] === 'm' ? 'K' : 'm') + v.encoded.slice(1);
  check(module.decode(mutated) === mutated, 'corrupt envelope must not decode');
  const h = host(page({hls: {h264: {url:v.encoded}}}));
  const r = await h.api.media.resolvePlayback(params, ctx);
  check(r.streams.length === 1 && r.streams[0].url === v.expected, 'actual HLS resolution ' + v.algo);
  check(r.streams[0].format === 'hls' && r.streams[0].headers.Referer === 'https://zh.xhamster.com/videos/neutral/', 'stream contract');
  check(h.calls[0].signal === ctx.signal, 'signal forwarding');
}
function legacy(text, algo) {
  const seed=0x12345678, next=module.prng(algo,seed), b=[algo,0x78,0x56,0x34,0x12];
  for(let p=0;p<text.length;p++) b.push(text.charCodeAt(p)^next());
  return b.map(x=>x.toString(16).padStart(2,'0')).join('');
}
for (let algo=1;algo<=7;algo++) {
  const u='https://media.fixture.invalid/legacy.m3u8';
  check(module.decode(legacy(u,algo))===u,'legacy whole envelope '+algo);
  check(module.decode('https://media.fixture.invalid/'+legacy('safe-path',algo)+'/index.m3u8')==='https://media.fixture.invalid/safe-path/index.m3u8','legacy path envelope '+algo);
}
for (const u of ['https://media.fixture.invalid/plain.mp4', 'https://media.fixture.invalid/plain.m3u8']) {
  const h=host(page({standard:{h264:[{url:u,quality:'720',label:'720p'}]}}));
  const r=await h.api.media.resolvePlayback(params,ctx);
  check(r.streams[0].url===u && r.streams[0].height===720,'plain source and quality');
}
async function rejects(body,code,status=200) {
  const h=host(body,status);
  try { await h.api.media.resolvePlayback(params,ctx); throw Error('expected failure'); }
  catch(e) { check(e.code===code,'error '+code+', got '+e.code); }
  check(h.calls.length===1,'no access-control retry');
}
await rejects('<script>no settings</script>','UPSTREAM_CHANGED');
await rejects(page({standard:{h264:[{url:'invalid-envelope'}]}}),'UPSTREAM_CHANGED');
await rejects(page({standard:{h264:[{url:'http://media.fixture.invalid/plain.mp4'}]}}),'UPSTREAM_CHANGED');
await rejects(page({hls:{h264:{url:'http://media.fixture.invalid/plain.m3u8'}}}),'UPSTREAM_CHANGED');
await rejects('unavailable','UPSTREAM_ERROR',403);
await rejects(page({hls:{h264:{url:'not_a_valid_payload'}}}),'UPSTREAM_CHANGED');
const bad=host('unused');try{await bad.api.media.resolvePlayback({},ctx);throw Error('expected error');}catch(e){check(e.code==='INVALID_ARGUMENT','missing episode');}check(bad.calls.length===0,'no request with missing episode');
const mixed = host(page({hls:{h264:{url:vectors[0].encoded}},standard:{h264:[
  {url:'https://media.fixture.invalid/valid1080.mp4',quality:'1080',label:'1080p'},
  {url:'http://media.fixture.invalid/insecure.mp4'},
  {url:'https://media.fixture.invalid/valid.mp4',quality:'720',label:'720p'}
]}}));
const mix = await mixed.api.media.resolvePlayback(params,ctx);
check(mix.streams.length===3 && mix.streams[0].format==='hls','mixed sources and HTTPS filtering');
const encodedStandard = host(page({standard:{h264:[{url:vectors[1].encoded,quality:'1080',label:'1080p'}]}}));
const standardResult = await encodedStandard.api.media.resolvePlayback(params,ctx);
check(standardResult.streams[0].url===vectors[1].expected,'encoded standard source');
const capped=host(page({standard:{h264:Array.from({length:20},(_,i)=>({url:'https://media.fixture.invalid/'+i+'.mp4',quality:String(i+1)}))}}));
const cap=await capped.api.media.resolvePlayback(params,ctx);
check(cap.streams.length===16 && cap.streams[0].height===16,'stream cap and sorting');
for(const code of ['CANCELLED','NETWORK','TIMEOUT','AUTH_REQUIRED']){
 const api=module.factory({PluginError,http:{fetch:async()=>{throw new PluginError(code,'injected');}}});
 try{await api.media.resolvePlayback(params,ctx);throw Error('expected error');}catch(e){check(e.code===code,'host error preserved '+code);}
}
check(module.decode('!invalid_payload!')==='!invalid_payload!','invalid alphabet');
// Measure 96 consecutive synchronous URL decodes in the real QuickJS engine.
// This stresses more than one maximum-size (16-stream) result, using neutral URLs.
for(let run=0;run<50;run++){
  const start=Date.now();
  for(let k=0;k<16;k++) for(const v of vectors) module.decode(v.encoded);
  maxSyncMs=Math.max(maxSyncMs,Date.now()-start);
}
check(maxSyncMs < 1000,'QuickJS one-second synchronous budget');
print(JSON.stringify({engine:'QuickJS',checks,maxSyncMs,networkRequests:0}));
}
main().catch(e => { print(String(e)); if (e.stack) print(e.stack); std.exit(1); });
