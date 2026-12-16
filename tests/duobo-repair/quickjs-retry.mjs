// Run from the plugin repository root: qjs -m tests/duobo-repair/quickjs-retry.mjs
// Real standalone QuickJS; host I/O is synthetic. No network or media is fetched.
import * as std from 'std';
import * as os from 'os';
let sliceStart = Date.now(), maxSyncMs = 0, assertions = 0;
function recordSlice() { maxSyncMs = Math.max(maxSyncMs, Date.now() - sliceStart); }
globalThis.setTimeout = (fn, delay) => { recordSlice(); return os.setTimeout(() => { sliceStart = Date.now(); fn(); }, delay); };
globalThis.clearTimeout = os.clearTimeout;
function check(value, label) { if (!value) throw Error(label); assertions++; }
class PluginError extends Error { constructor(code, message) { super(message); this.code = code; } }
const source = std.loadFile('plugins/duobo.js');
if (!source) throw Error('Run from the plugin repository root');
const loadStart = Date.now();
const { factory, meta } = new Function(source.replace('export const meta =', 'const meta =').replace('export default function (hg)', 'function factory(hg)') + ';return {factory,meta};')();
const loadMs = Date.now() - loadStart;
check(meta.version === '1.0.3', 'production version unchanged');
check(meta.allowInsecureHttp !== true, 'HTTPS remains required');
const key = '2026/11/19/technical sample+百分号%#&.mp4';
function cachedHost() {
  const parts = [{ts:Date.now(),stat:{}},[[42,'2026-11-19','技术夹具',0,[],'']],[],{42:[[key,1024,1]]}].map(JSON.stringify);
  const hg = { PluginError, requests:0, storage:{get:async k => k === 'idx:n' ? 4 : k === 'idx:sizes' ? [1,1,1,1] : parts[Number(k.split(':')[1])]}, http:{fetch:async () => { hg.requests++; throw Error('Unexpected I/O'); }} };
  return hg;
}
async function main() {
  for (const reason of ['play','preload','refresh']) {
    const hg = cachedHost();
    const out = await factory(hg).media.resolvePlayback({mediaId:'42',episodeId:'0',playlistId:'main',reason},{});
    const s = out.streams[0];
    check(s.url === 'https://sgp1.vultrobjects.com/pan.duobo.vip/uploads/' + key.split('/').map(encodeURIComponent).join('/'), reason + ' exact once-encoded URL');
    check(s.format === 'progressive' && s.kind === 'media', reason + ' progressive contract');
    check(s.headers.Referer === 'https://duobo.vip/' && s.headers['User-Agent'] === meta.defaultHeaders['User-Agent'], reason + ' media headers');
    check(hg.requests === 0, reason + ' no blocking preflight');
  }
  const hg = cachedHost(), api = factory(hg);
  const detail = await api.media.getDetail({id:'42'},{});
  check(detail.playlists[0].id === 'main' && detail.playlists[0].episodes[0].id === '0', 'stable episode identity');
  try { await api.media.resolvePlayback({mediaId:'42',episodeId:'2'},{}); throw Error('unexpected success'); }
  catch(e) { check(e.code === 'NOT_FOUND', 'whitelisted missing file'); }
  const signal = {}, calls = [];
  const brokenHost = {PluginError,storage:{get:async()=>undefined},http:{fetch:async req=>{
    calls.push(req);
    if (req.url.indexOf('https://sgp1.vultrobjects.com/') === 0) {
      check(req.headers.Referer === 'https://duobo.vip/', 'bucket Referer preserved');
      return {ok:false,status:503,data:'<html>Service Unavailable</html>',headers:{'content-type':'text/html'}};
    }
    return {ok:true,status:200,data:[],headers:{'x-wp-totalpages':'1'}};
  }}};
  try { await factory(brokenHost).ui.submit({actionId:'rebuild',values:{}},{signal}); throw Error('unexpected rebuild success'); }
  catch(e) { check(e.code === 'UPSTREAM_ERROR', '503 is whitelisted upstream failure'); }
  check(calls.every(r=>r.signal === signal), 'explicit rebuild propagates cancellation signal');
  // The real bundled seed is used without printing any content metadata.
  const seeded = await factory(brokenHost).media.resolvePlayback({mediaId:'8686',episodeId:'0',reason:'play'},{});
  check(seeded.streams.length === 1 && seeded.streams[0].url.indexOf('https://sgp1.vultrobjects.com/pan.duobo.vip/uploads/') === 0, 'upstream failure preserves seed fallback');
  recordSlice();
  check(maxSyncMs < 1000, 'observed standalone synchronous slices below 1 second');
  print(JSON.stringify({engine:'QuickJS standalone',assertions,pass:true,moduleLoadMs:loadMs,maxObservedSyncMs:maxSyncMs,network:'mocked',hostBudgetEnforced:false}));
}
main().catch(e=>{ std.err.puts('FAIL: '+e.message+'\n'); std.exit(1); });
