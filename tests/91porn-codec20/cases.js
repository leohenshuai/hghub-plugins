// Neutral MP4 metadata only: no media payload, credentials, live URLs or decryption.
export async function run(factory) {
  class PluginError extends Error { constructor(code, message, options) { super(message); this.code = code; this.options = options; } }
  const BASE = 'https://sp2026.com', CDN = 'https://cdn.fixture.invalid/';
  function check(v, label) { if (!v) throw Error(label); }
  function concat(...parts) { const a = []; for (const p of parts) a.push(...p); return a; }
  function u32(v) { return [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
  function box(name, data) { return concat(u32(data.length + 8), [...name].map(x => x.charCodeAt(0)), data); }
  function ue(v) { const n = (v + 1).toString(2); return '0'.repeat(n.length - 1) + n; }
  function avc(profile = 100, depth = 8) {
    let bits = ue(0);
    if ([100, 110, 122, 244].includes(profile)) bits += ue(1) + ue(depth - 8) + ue(depth - 8);
    bits += '1'; while (bits.length % 8) bits += '0';
    const sps = [103, profile, 0, 30];
    for (let i = 0; i < bits.length; i += 8) sps.push(parseInt(bits.slice(i, i + 8), 2));
    return box('avcC', concat([1, profile, 0, 30, 255, 225, 0, sps.length], sps, [1, 0, 2, 104, 128]));
  }
  function mp4(config = avc(), type = 'avc1', padding = []) {
    return new Uint8Array(concat(box('ftyp', [105, 115, 111, 109, 0, 0, 0, 0]),
      box('moov', concat(padding, box('trak', box('mdia', box('minf', box('stbl', box('stsd', concat([0, 0, 0, 0, 0, 0, 0, 1], box(type, concat(new Array(78).fill(0), config))))))))))));
  }
  const high = mp4(avc(110, 10)), normal = mp4(), hevc = mp4(box('hvcC', [1, ...new Array(22).fill(0)]), 'hvc1');
  function page(names, encoded) {
    return '<title>Neutral fixture</title><div id="player_one">' + (encoded ? 'strencode2("' + encodeURIComponent('<source src="' + CDN + encoded + '">') + '");' : '') +
      names.map(n => '<source src="' + CDN + n + '" type="video/mp4">').join('') + '</div>';
  }
  function host(html, responses, seed = {}, ctx = { signal: { aborted: false }, deadline: Date.now() + 30000 }) {
    const store = new Map(Object.entries(seed)), calls = [];
    const hg = { PluginError, env: { media: { codecs: ['h264', 'hevc'] } }, endpoint: { current: { url: BASE } }, log: { info() {} },
      storage: { get: async k => store.get(k), set: async (k, v) => store.set(k, v) },
      http: { fetch: async r => {
        calls.push(r);
        if (r.responseType !== 'bytes') return { ok: true, status: 200, data: html };
        const item = responses[r.url.slice(CDN.length)];
        if (item instanceof Error) throw item;
        if (typeof item === 'function') return item(r);
        return { ok: true, status: 206, headers: { 'content-range': 'bytes 0-65535/1000000' }, data: item || normal };
      } } };
    return { api: factory(hg), calls, store, ctx };
  }
  async function play(h, codecs = ['h264', 'hevc'], reason = 'play') { return h.api.media.resolvePlayback({ mediaId: 'neutral01', episodeId: 'neutral01', codecs, reason }, h.ctx); }
  async function rejects(h, code) {
    try { await play(h); } catch (e) { check(e.code === code, 'expected ' + code + ', got ' + e.code); return e; }
    throw Error('expected rejection ' + code);
  }
  const tests = [];
  function test(name, fn) { tests.push([name, fn]); }
  test('true High10 retained; actionable message, no claim site has no alternatives', async () => {
    const h = host(page(['ten.mp4']), { 'ten.mp4': high }); const e = await rejects(h, 'UNSUPPORTED');
    check(/10 位/.test(e.message) && /换源/.test(e.message) && !/站点也没有提供其它清晰度/.test(e.message), 'accurate unsupported guidance');
    check(!h.store.has('91porn:urlcache:v1'), 'do not cache rejected media');
  });
  test('High10 followed by public H2648 actually selects and caches compatible stream', async () => {
    const h = host(page(['ten.mp4', 'eight.mp4']), { 'ten.mp4': high, 'eight.mp4': normal });
    const p = await play(h); check(p.streams[0].url.endsWith('/eight.mp4') && p.streams[0].codec === 'h264', 'select 8bit');
    const cached = h.store.get('91porn:urlcache:v1'); check(JSON.stringify(cached).includes('eight.mp4'), 'cache selected stream');
  });
  test('encoded first candidate does not suppress direct compatible source', async () => {
    const h = host(page(['eight.mp4'], 'ten.mp4'), { 'ten.mp4': high }); check((await play(h)).streams[0].url.endsWith('/eight.mp4'), 'encoded + direct');
  });
  test('HEVC alternate gated by actual host codec capability', async () => {
    const h = host(page(['ten.mp4', 'hevc.mp4']), { 'ten.mp4': high, 'hevc.mp4': hevc });
    check((await play(h)).streams[0].codec === 'hevc', 'select HEVC');
    const no = host(page(['ten.mp4', 'hevc.mp4']), { 'ten.mp4': high, 'hevc.mp4': hevc });
    try { await play(no, ['h264']); } catch (e) { check(e.code === 'UNSUPPORTED', 'unsupported HEVC'); return; } throw Error('unavailable HEVC passed');
  });
  test('mdat text avcC is not a codec record', async () => {
    const fake = box('mdat', [97, 118, 99, 67, 1, 110, 0, 30, 0, 0]);
    const h = host(page(['fake.mp4']), { 'fake.mp4': new Uint8Array(concat(fake, normal)) }); check((await play(h)).streams[0].codec === 'h264', 'skip fake marker');
  });
  test('avcC in free metadata ignored and real config beyond 4KiB found', async () => {
    const h = host(page(['padded.mp4']), { 'padded.mp4': mp4(avc(), 'avc1', box('free', concat([97,118,99,67,1,110], new Array(5000).fill(0)))) });
    check((await play(h)).streams[0].codec === 'h264', 'find structural avcC');
  });
  test('High4228 is unsupported profile but not falsely called 10bit', async () => {
    const h = host(page(['422.mp4']), { '422.mp4': mp4(avc(122, 8)) }); const e = await rejects(h, 'UNSUPPORTED');
    check(/8 位/.test(e.message) && !/10 位/.test(e.message), 'real depth not guessed from profile');
  });
  test('truncated or unknown metadata stays unknown, never invents codec', async () => {
    const h = host(page(['unknown.mp4']), { 'unknown.mp4': new Uint8Array([0, 0, 0, 1, 97,118,99,67,1,110]) });
    check(!(await play(h)).streams[0].codec, 'no metadata claim');
  });
  test('known incompatible candidate does not reject a declared unknown fallback', async () => {
    const h = host(page(['ten.mp4','unknown.mp4']), { 'ten.mp4': high, 'unknown.mp4': new Uint8Array(20) });
    const result = await play(h);
    check(result.streams.length === 1 && result.streams[0].url.endsWith('/unknown.mp4') && !result.streams[0].codec, 'return only unknown, not verified codec');
    const cached = JSON.stringify(h.store.get('91porn:urlcache:v1'));
    check(cached.includes('unknown.mp4') && !cached.includes('ten.mp4'), 'never cache blocked High10');
  });
  for (const code of ['NETWORK', 'TIMEOUT', 'CANCELLED', 'RATE_LIMITED', 'UPSTREAM_ERROR']) test('preserves ' + code, async () => {
    const h = host(page(['error.mp4']), { 'error.mp4': new PluginError(code, 'neutral failure') }); await rejects(h, code);
  });
  test('network failure recovers only with proven compatible public alternative', async () => {
    const h = host(page(['bad.mp4', 'eight.mp4']), { 'bad.mp4': new PluginError('NETWORK', 'neutral') }); check((await play(h)).streams[0].codec === 'h264', 'real alternative');
  });
  test('pre-aborted and expired calls do not fetch media', async () => {
    for (const code of ['CANCELLED', 'TIMEOUT']) {
      const ctx = { signal: { aborted: code === 'CANCELLED' }, deadline: code === 'TIMEOUT' ? Date.now() - 1 : Date.now() + 30000 };
      const h = host(page(['eight.mp4']), {}, {}, ctx); await rejects(h, code); check(!h.calls.some(x => x.responseType === 'bytes'), 'no media after cancel/deadline');
    }
  });
  test('aborted during head request cannot return playback', async () => {
    const h = host(page(['eight.mp4']), { 'eight.mp4': () => { h.ctx.signal.aborted = true; return { ok: true, status: 206, data: normal }; } }); await rejects(h, 'CANCELLED');
  });
  test('cached High10 does not bypass probe; public alternative recovers', async () => {
    const seed = { '91porn:urlcache:v1': { neutral01: { url: CDN + 'ten.mp4', exp: Date.now() + 60000 } } };
    const h = host(page(['eight.mp4']), { 'ten.mp4': high }, seed); check((await play(h)).streams[0].url.endsWith('/eight.mp4'), 'reject cached high10');
  });
  test('refresh does not reuse cached signed stream', async () => {
    const h = host(page(['fresh.mp4']), {}, { '91porn:urlcache:v1': { neutral01: { url: CDN + 'old.mp4', exp: Date.now() + 60000 } } });
    check((await play(h, ['h264'], 'refresh')).streams[0].url.endsWith('/fresh.mp4'), 'refresh actual page');
  });
  test('candidate count hard bounded at four', async () => {
    const names = ['a.mp4','b.mp4','c.mp4','d.mp4','e.mp4'], map = {}; names.forEach(n => map[n] = high);
    const h = host(page(names), map); await rejects(h, 'UNSUPPORTED'); check(h.calls.filter(x => x.responseType === 'bytes').length === 4, 'four probe cap');
  });
  test('HTTP failure is not successful playback', async () => {
    const h = host(page(['denied.mp4']), { 'denied.mp4': () => ({ ok: false, status: 403, data: normal }) }); await rejects(h, 'UPSTREAM_ERROR');
  });
  test('nonzero Content-Range rejected', async () => {
    const h = host(page(['bad.mp4']), { 'bad.mp4': () => ({ ok: true, status: 206, headers: {'content-range':'bytes 20-65555/1000000'}, data: normal }) }); await rejects(h, 'UPSTREAM_ERROR');
  });
  test('ordinary H264 source remains playable without alternative or metadata claim requirement', async () => {
    const h = host(page(['eight.mp4']), {}); check((await play(h)).streams[0].url === CDN + 'eight.mp4', 'baseline playback preserved');
  });
  test('true High10 alone remains UNSUPPORTED', async () => {
    const h = host(page(['ten.mp4']), { 'ten.mp4': high }); await rejects(h, 'UNSUPPORTED');
  });
  test('High10 profile does not imply 10bit when SPS says 8bit', async () => {
    const h = host(page(['profile.mp4']), { 'profile.mp4': mp4(avc(110, 8)) });
    const e = await rejects(h, 'UNSUPPORTED'); check(/8 位/.test(e.message) && !/10 位/.test(e.message), 'profile and bit depth separated');
  });
  test('source attribute order does not lose a declared candidate', async () => {
    const html = page(['eight.mp4']).replace('<source src=', '<source type="video/mp4" src=');
    const h = host(html, {}); check((await play(h)).streams[0].url.endsWith('/eight.mp4'), 'declared source preserved');
  });
  test('maximum bounded header scanning stays finite without guessing a codec', async () => {
    const b = new Uint8Array(65536);
    for (let p = 0; p < b.length; p += 8) b.set([0,0,0,8,102,114,101,101], p);
    const h = host(page(['bounded.mp4']), { 'bounded.mp4': b }); check(!(await play(h)).streams[0].codec, 'unknown bounded metadata');
  });
  test('head probe retains signal, bounded bytes and deadline timeout', async () => {
    const ctx = { signal: { aborted: false }, deadline: Date.now() + 1500 };
    const h = host(page(['eight.mp4']), {}, {}, ctx); await play(h);
    const r = h.calls.filter(x => x.responseType === 'bytes')[0];
    check(r.headers.Range === 'bytes=0-65535' && r.maxBytes === 65536 && r.retry === 0, 'bounded head request');
    check(r.signal === ctx.signal && r.timeoutMs > 0 && r.timeoutMs <= 1500, 'signal and remaining deadline retained');
  });
  test('commented High10 source is never probed or selected before a real source', async () => {
    const html = '<!-- <source src="' + CDN + 'decoy.mp4"> -->' + page(['eight.mp4']);
    const h = host(html, { 'decoy.mp4': high });
    check((await play(h)).streams[0].url.endsWith('/eight.mp4'), 'real source retained');
    check(!h.calls.some(r => r.url.endsWith('/decoy.mp4')), 'comment source not probed');
  });
  test('commented compatible alternative cannot rescue real High10 or change the work', async () => {
    const html = page(['ten.mp4']) + '<!-- <source src="' + CDN + 'other.mp4"> -->';
    const h = host(html, { 'ten.mp4': high }); await rejects(h, 'UNSUPPORTED');
    check(!h.calls.some(r => r.url.endsWith('/other.mp4')), 'comment alternate never selected');
  });
  test('commented encoded URL is excluded while an active compatible fallback survives', async () => {
    const html = '<!-- ' + page([], 'decoy.mp4') + ' -->' + page(['eight.mp4']);
    const h = host(html, { 'decoy.mp4': high }); check((await play(h)).streams[0].url.endsWith('/eight.mp4'), 'active fallback');
    check(!h.calls.some(r => r.url.endsWith('/decoy.mp4')), 'comment encoded source excluded');
  });
  test('unclosed and alternate-terminated HTML comments cannot expose source text', async () => {
    for (const ending of ['', '--!>']) {
      const html = page(['ten.mp4']) + '<!-- <source src="' + CDN + 'other.mp4">' + ending;
      const h = host(html, { 'ten.mp4': high }); await rejects(h, 'UNSUPPORTED');
      check(!h.calls.some(r => r.url.endsWith('/other.mp4')), 'comment terminator handled');
    }
  });
  test('raw script and textarea source strings are not real alternatives', async () => {
    const html = page(['ten.mp4']) + '<script>var text=\'<source src="' + CDN + 'other.mp4">\';</script><textarea><source src="' + CDN + 'text.mp4"></textarea>';
    const h = host(html, { 'ten.mp4': high }); await rejects(h, 'UNSUPPORTED');
    check(h.calls.filter(r => r.responseType === 'bytes').length === 1, 'raw text not probed');
  });
  test('dynamic host deadline getter is re-read for each probe, not reset by fallback', async () => {
    let deadline = Date.now() + 30000;
    const ctx = { signal: { aborted: false }, get deadline() { return deadline; } };
    const h = host(page(['ten.mp4', 'eight.mp4']), { 'ten.mp4': () => { deadline = Date.now() - 1; return { ok: true, status: 206, data: high }; } }, {}, ctx);
    await rejects(h, 'TIMEOUT'); check(h.calls.filter(r => r.responseType === 'bytes').length === 1, 'no second request after deadline');
  });
  test('nullable host deadline does not manufacture a timeout or swallow a network error', async () => {
    const ctx = { signal: { aborted: false }, get deadline() { return null; } };
    const h = host(page(['eight.mp4']), {}, {}, ctx); await play(h);
    check(h.calls.filter(r => r.responseType === 'bytes')[0].timeoutMs === 6000, 'paused deadline default');
    const failed = host(page(['error.mp4']), { 'error.mp4': new PluginError('NETWORK', 'neutral') }, {}, ctx); await rejects(failed, 'NETWORK');
  });
  let passed = 0, failed = 0, maxMs = 0;
  for (const [name, fn] of tests) {
    const start = Date.now();
    try { await fn(); passed++; console.log('PASS ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + ': ' + e.message); }
    maxMs = Math.max(maxMs, Date.now() - start);
  }
  console.log(JSON.stringify({ passed, failed, maxCaseMs: maxMs }));
  if (failed) throw Error(failed + ' codec regression(s)');
}
