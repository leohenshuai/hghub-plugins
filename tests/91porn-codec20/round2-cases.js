// Round two: metadata-only evidence collection; deliberately no live requests.
export async function runRound2(factory) {
  class PluginError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const CDN = 'https://cdn.fixture.invalid/';
  function box(t, b) { const n = b.length + 8; return [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255, ...[...t].map(c => c.charCodeAt(0)), ...b]; }
  function mp4(profile, depth) {
    // SPS prefix: id=0, chroma=1, depth offsets=0 or 2 (not a video frame).
    const sps = [103, profile, 0, 30, depth === 10 ? 0xa6 : 0xac, 0xc0];
    const config = box('avcC', [1, profile, 0, 30, 255, 225, 0, sps.length, ...sps, 1, 0, 2, 104, 128]);
    return new Uint8Array(box('moov', box('trak', box('mdia', box('minf', box('stbl', box('stsd', [0,0,0,0,0,0,0,1, ...box('avc1', [...new Array(78).fill(0), ...config])])))))));
  }
  const high = mp4(110, 10), normal = mp4(100, 8);
  function host(names, replies, loggedIn = false) {
    const logs = [], calls = [], store = new Map(loggedIn ? [['91porn:accountOrigin:v1', 'https://sp2026.com']] : []);
    const html = '<title>DO_NOT_LOG_TITLE</title><div id="player_one">' + names.map(n => '<source src="' + CDN + n + '">').join('') + '</div>';
    const api = factory({ PluginError, env: {media:{codecs:['h264']}}, endpoint: {current:{url:'https://sp2026.com'}},
      storage:{get:async k=>store.get(k),set:async(k,v)=>store.set(k,v)}, log:{info:x=>logs.push(x)},
      http:{fetch:async r=>{ calls.push(r); if(r.responseType!=='bytes')return {ok:true,status:200,data:html};
        const value=replies[r.url.slice(CDN.length)];if(value instanceof Error)throw value;
        return {ok:true,status:206,data:value||normal}; }} });
    return {api,logs,calls,store};
  }
  async function play(h) { return h.api.media.resolvePlayback({mediaId:'neutral02',episodeId:'neutral02',codecs:['h264'],reason:'play'}, {signal:{aborted:false},deadline:Date.now()+30000}); }
  function check(v,m){if(!v)throw Error(m);}
  function records(h){return h.logs.filter(s=>s.startsWith('91codec20 ')).map(s=>JSON.parse(s.slice(10)));}
  async function reject(h, code){try{await play(h);}catch(e){check(e.code===code,'expected '+code+' got '+e.code);return e;}throw Error('expected rejection');}
  const tests=[
    ['authenticated resolve exports codec metadata without exporting session',async()=>{
      const h=host(['ten.mp4?private-signature=DO_NOT_LOG_SIGNATURE'],{'ten.mp4?private-signature=DO_NOT_LOG_SIGNATURE':high},true);await reject(h,'UNSUPPORTED');
      const r=records(h);check(r.some(x=>x.stage==='head'&&x.profile===110&&x.depth===10),'actual depth evidence');
      const text=JSON.stringify(r);check(!/https|DO_NOT_LOG|Cookie|signature|neutral02/.test(text),'no URL body or session');
      const page=h.calls.find(x=>x.responseType!=='bytes');check(page.credentials==='include'&&!page.headers.Cookie,'same host authenticated request without exported Cookie');
    }],
    ['known compatible alternative is actually selected and recorded',async()=>{
      const h=host(['ten.mp4','eight.mp4'],{'ten.mp4':high});const p=await play(h);check(p.streams[0].url.endsWith('/eight.mp4'),'compatible selected');
      check(records(h).some(x=>x.stage==='selection'&&x.outcome==='confirmed'),'confirmed result');
    }],
    ['HLS alone remains unverified playback candidate; no manifest or segment fetched',async()=>{
      const h=host(['stream.m3u8'],{});const p=await play(h);check(p.streams[0].format==='hls'&&!p.streams[0].codec,'no invented codec');
      check(h.calls.length===1,'no new HLS fetch');check(records(h).some(x=>x.outcome==='unverified'),'unknown reported');
    }],
    ['High10 plus unknown HLS returns only the unverified declared fallback',async()=>{
      const h=host(['ten.mp4','stream.m3u8'],{'ten.mp4':high});const p=await play(h);
      check(p.streams.length===1&&p.streams[0].url.endsWith('/stream.m3u8')&&!p.streams[0].codec,'only real HLS fallback, no invented codec');
      check(records(h).some(x=>x.outcome==='unverified'&&x.unknown===1&&x.blocked),'unverified not confirmed');
      const cache=JSON.stringify(h.store.get('91porn:urlcache:v1'));check(cache.includes('stream.m3u8')&&!cache.includes('ten.mp4'),'blocked source not cached');
    }],
    ['unknown progressive before known compatible fallback does not prevent selection',async()=>{
      const h=host(['unknown.mp4','eight.mp4'],{'unknown.mp4':new Uint8Array(16)});const p=await play(h);
      check(p.streams[0].url.endsWith('/eight.mp4'),'unknown does not shadow actual compatible fallback');
    }],
    ['probe error messages never enter codec diagnostic records',async()=>{
      const h=host(['error.mp4'],{'error.mp4':new PluginError('NETWORK','https://secret.invalid/?token=DO_NOT_LOG')});await reject(h,'NETWORK');
      check(records(h).some(x=>x.stage==='probe-error'&&x.code==='NETWORK'),'sanitized error code');
      check(!/https|DO_NOT_LOG|token/.test(JSON.stringify(records(h))),'no raw exception text');
    }],
    ['mixed High10 HLS and unknown MP4 retain actual declared order both directions',async()=>{
      for(const names of [['ten.mp4','first.m3u8','second.mp4'],['first.mp4','ten.mp4','second.m3u8']]){
        const replies={'ten.mp4':high};for(const name of names)if(name!=='ten.mp4'&&name.endsWith('.mp4'))replies[name]=new Uint8Array(24);
        const h=host(names,replies);const p=await play(h);const expected=names.filter(x=>x!=='ten.mp4');
        check(p.streams.map(s=>s.url.slice(CDN.length)).join(',')===expected.join(','),'original unknown order');
        check(p.streams.every(s=>!s.codec),'unknown headers never prove codec');
        check(records(h).some(x=>x.stage==='selection'&&x.outcome==='unverified'&&x.unknown===2&&x.confirmed===0),'not verified compatible');
        const cache=JSON.stringify(h.store.get('91porn:urlcache:v1'));check(cache.includes(expected[0])&&!cache.includes('ten.mp4'),'cache first actual fallback only');
      }
    }],
    ['all known unsupported candidates still reject without caching',async()=>{
      const h=host(['ten.mp4','also-ten.mp4'],{'ten.mp4':high,'also-ten.mp4':high});await reject(h,'UNSUPPORTED');
      check(!h.store.has('91porn:urlcache:v1'),'no cache for known unsupported');
      check(records(h).some(x=>x.outcome==='unsupported'&&x.unknown===0),'all known bad');
    }],
    ['network and upstream failure do not poison an actual returned unknown candidate',async()=>{
      for(const code of ['NETWORK','UPSTREAM_ERROR'])for(const names of [['bad.mp4','stream.m3u8'],['unknown.mp4','bad.mp4']]){
        const h=host(names,{'bad.mp4':new PluginError(code,'neutral'),'unknown.mp4':new Uint8Array(16)});const p=await play(h);
        check(p.streams.length===1&&!p.streams[0].url.endsWith('/bad.mp4')&&!p.streams[0].codec,'return unknown, not failed URL');
        check(records(h).some(x=>x.outcome==='unverified'&&x.probeError),'error remains visible in diagnostics');
      }
    }],
    ['terminal cancellation timeout rate and authentication errors still stop after unknown candidate',async()=>{
      for(const code of ['CANCELLED','TIMEOUT','RATE_LIMITED','AUTH_REQUIRED','AUTH_EXPIRED','CONTENT_LOCKED']){
        const h=host(['unknown.mp4','error.mp4'],{'unknown.mp4':new Uint8Array(16),'error.mp4':new PluginError(code,'neutral')});
        await reject(h,code);check(!h.store.has('91porn:urlcache:v1'),'terminal error never caches candidate');
      }
    }],
  ];
  let passed=0;for(const[name,fn]of tests){await fn();passed++;console.log('PASS '+name);}console.log('round2 '+passed+'/'+tests.length+' passed');
}
