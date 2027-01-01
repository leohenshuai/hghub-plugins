import fs from 'node:fs'; import assert from 'node:assert/strict';
const src = fs.readFileSync(process.argv[2] || 'plugins/mrds.js');
const factory = (await import('data:text/javascript;base64,' + src.toString('base64'))).default;
class PluginError extends Error { constructor(c, m) { super(m); this.code = c; } }
const gate = '<title>Loading</title><script>document.cookie="mdv="+n</script>';
const page = (c, t) => `<article><a href="/archives/1/"><h2 class="post-card-title">x</h2></a></article><div data-current-page="${c}" data-total-pages="${t}"><ul class="page-navigator pager-pages"><li class="next"><button disabled></button></li></ul></div>`;
// 模拟站点：凭据只认验证网页的 User-Agent
const make = (ver, webUA, body = page(1, 2)) => { const store = {}; let verified = '';
  const api = factory({ PluginError, env: { features: ['webview', 'webview.manual-completion'] }, endpoint: { current: null },
    settings: { get: k => k === 'iosVersion' ? ver : undefined }, storage: { get: async k => store[k], set: async (k, v) => { store[k] = v; }, delete: async k => { delete store[k]; } },
    cookies: { clear: async () => {} }, webview: { open: async () => { verified = webUA; return {}; } },
    http: { fetch: async r => { const ok = verified && r.headers['User-Agent'] === verified; return { url: r.url, ok, status: ok ? 200 : 403, data: ok ? body : gate }; } } });
  return { api, store }; };
const ios = v => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`;
let h = make(undefined, ios('16_3'));
await assert.rejects(h.api.home.getSections({}, {}), { code: 'INTERACTION_REQUIRED' });
assert.equal((await h.api.auth.submit({ methodId: 'web-verify' }, {})).status, 'ok');
assert.equal((await h.api.catalog.list({ categoryId: 'mrds' }, {})).next, '2');
h = make('17.0', ios('17_0')); assert.equal((await h.api.auth.submit({ methodId: 'web-verify' }, {})).status, 'ok');
h = make('16.3', ios('17_0')); await assert.rejects(h.api.auth.submit({ methodId: 'web-verify' }, {}), /iOS 系统版本/); assert(!h.store.verified);
h = make('16.3', ios('16_3'), page(2, 2)); await h.api.auth.submit({ methodId: 'web-verify' }, {});
assert.equal((await h.api.catalog.list({ categoryId: 'mrds', cursor: '2' }, {})).next, null);
const pic = 'https://pic.example/upload_01/xiao/20270101/1.jpeg';
const card = inner => `<article class=""><a href="/archives/1/">${inner}<h2 class="post-card-title">x</h2></a></article>`;
for (const inner of [`<div class="blog-background" z-bg-loader-url="${pic}"></div>`, `<meta itemprop="image" content="${pic}">`, `<script>loadBannerDirect('${pic}')</script>`]) {
  h = make('16.3', ios('16_3'), card(inner)); await h.api.auth.submit({ methodId: 'web-verify' }, {});
  const it = (await h.api.home.getSections({}, {})).items[0].items[0]; assert.equal(it.cover.url, pic); assert.equal(it.cover.transform.type, 'aes-cbc');
}
console.log('PASS mrds verification UA binding, pager and covers');
