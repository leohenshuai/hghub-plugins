import fs from 'node:fs'; import assert from 'node:assert/strict';
const factory = (await import('data:text/javascript;base64,' + fs.readFileSync(process.argv[2] || 'plugins/91porn.js').toString('base64'))).default;
class PluginError extends Error { constructor(c, m) { super(m); this.code = c; } }
const SITE = 'https://91porn.com', gate = '<title>Just a moment...</title>';
const ios = v => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`;
// 模拟主站：验证结果只认验证窗口的 User-Agent，且必须随账号会话发送
const make = (ver, webUA) => { const store = {}, calls = []; let verified = '';
  const api = factory({ PluginError, env: { features: ['webview', 'webview.manual-completion'] }, endpoint: { current: { url: SITE } },
    settings: { get: k => k === 'iosVersion' ? ver : undefined }, storage: { get: async k => store[k], set: async (k, v) => { store[k] = v; }, delete: async k => { delete store[k]; } },
    cookies: { clear: async () => {} }, webview: { open: async () => { verified = webUA; return {}; } },
    html: { parse: () => ({ first: () => null, select: () => [{ attr: () => '/logout.php' }] }) },
    http: { fetch: async r => { calls.push(r); const ok = verified && r.credentials === 'include' && r.headers['User-Agent'] === verified; return { url: r.url, ok, status: ok ? 200 : 403, data: ok ? '<a href="/logout.php">x</a>' : gate }; } } });
  return { api, store, calls }; };
let h = make(undefined, ios('16_3'));
assert.equal((await h.api.auth.submit({ methodId: 'web-main' }, {})).status, 'ok'); assert(Object.values(h.store).includes(SITE));
h = make('17.0', ios('17_0')); assert.equal((await h.api.auth.submit({ methodId: 'web-main' }, {})).status, 'ok');
h = make('16.3', ios('17_0')); await assert.rejects(h.api.auth.submit({ methodId: 'web-main' }, {}), e => e.code === 'INTERACTION_REQUIRED' && /iOS 系统版本/.test(e.message));
assert(!Object.values(h.store).includes(SITE)); assert(h.calls.every(c => new URL(c.url).origin === SITE), '账号核对不换站');
// 播放器地址写在 <script><!-- … //--></script> 内（浏览器会执行）；脚本外的注释仍是诱饵
const enc = u => `document.write(strencode2("${[...`<source src='${u}' type='video/mp4'>`].map(c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('')}"));`;
const page = `<video id="player_one"><!-- <source src="https://cdn.example/decoy.mp4" type='video/mp4'> --><!-- <script>${enc('https://cdn.example/old.mp4')}</script> --><script>\n<!--\n${enc('https://cdn.example/real.m3u8')}\n//-->\n</script></video>`;
const api = factory({ PluginError, env: { features: [] }, endpoint: { current: { url: SITE } }, settings: { get: () => undefined }, log: { info() {}, warn() {} },
  storage: { get: async () => undefined, set: async () => {}, delete: async () => {} },
  http: { fetch: async r => r.url.includes('/view_video.php') ? { url: r.url, ok: true, status: 200, data: page, headers: {} } : { url: r.url, ok: false, status: 404, data: '', headers: {} } } });
const streams = (await api.media.resolvePlayback({ mediaId: 'abc123', episodeId: 'abc123', playlistId: 'main', reason: 'play' }, {})).streams;
assert.deepEqual(streams.map(x => x.url), ['https://cdn.example/real.m3u8']);
console.log('PASS 91porn verification UA binding, script-wrapped player url');
