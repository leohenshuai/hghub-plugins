// 新宿主返回真实 UA / 老宿主不返回；站点凭据只认验证窗口的 UA。
const ios = v => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`;
const REAL = ios('17_1') + ' RealView';
function ok(x, message) { if (!x) throw new Error(message); }
class PluginError extends Error { constructor(c, m) { super(m); this.code = c; } }

const SITES = {
  mrds: {
    method: 'web-verify',
    body: '<article><a href="/archives/1/"><h2 class="post-card-title">x</h2></a></article><div class="dplayer" data-config=\'{"video":{"url":"https://cdn.example/a.m3u8","type":"hls"}}\'></div>',
    gate: '<script>document.cookie="mdv="+n</script>',
    browse: api => api.home.getSections({}, {}),
  },
  '91porn': {
    method: 'web-main',
    body: '<a href="/logout.php">x</a>',
    gate: '<title>Just a moment...</title>',
    browse: api => api.auth.getProfile({}, {}),
  },
};

export async function run(load) {
  for (const id of Object.keys(SITES)) {
    const site = SITES[id], factory = load(id);
    const store = {}, sent = [];
    let webview = REAL, reported = true, accepted = '';
    const make = () => factory({
      PluginError, env: { features: ['webview', 'webview.manual-completion'] }, endpoint: { current: null },
      settings: { get: () => undefined }, log: { info() {}, warn() {} },
      storage: { get: async k => store[k], set: async (k, v) => { store[k] = v; }, delete: async k => { delete store[k]; } },
      cookies: { clear: async () => {} },
      webview: { open: async () => { accepted = webview; return reported ? { finalUrl: '', userAgent: webview } : { finalUrl: '' }; } },
      html: { parse: () => ({ first: () => null, select: () => [{ attr: () => '/logout.php' }] }) },
      http: { fetch: async r => {
        const ua = r.headers['User-Agent']; sent.push(ua);
        const pass = ua === accepted;
        return { url: r.url, ok: pass, status: pass ? 200 : 403, data: pass ? site.body : site.gate, headers: {} };
      } },
    });
    const submit = api => api.auth.submit({ methodId: site.method }, {});

    // 新宿主：验证后的第一个请求就用真实 UA，默认设置 16.3 也能通过
    let api = make();
    ok((await submit(api)).status === 'ok', id + ' new host');
    ok(sent.length && sent.every(ua => ua === REAL), id + ' first request after verification');

    // 重启后的新实例直接沿用持久化值
    sent.length = 0; api = make();
    await site.browse(api);
    ok(sent.length && sent.every(ua => ua === REAL), id + ' persisted');
    if (id === 'mrds') {
      api = make();
      const s = await api.media.resolvePlayback({ mediaId: '1', episodeId: '1' }, {});
      ok(s.streams[0].headers['User-Agent'] === REAL, id + ' stream headers');
    }

    // 系统升级：重新验证覆盖旧值
    webview = ios('18_0') + ' Upgraded'; sent.length = 0; api = make();
    ok((await submit(api)).status === 'ok' && sent.every(ua => ua === webview), id + ' upgraded');

    // 成功结果不含 userAgent（老宿主）：清除旧值，回退 iosVersion
    webview = ios('16_3'); reported = false; sent.length = 0; api = make();
    ok((await submit(api)).status === 'ok' && sent.every(ua => ua === webview), id + ' old host fallback');
    ok(!('webviewUA' in store), id + ' stale value cleared');

    // 老宿主且版本不符：仍提示核对设置
    webview = ios('17_0'); api = make();
    let error;
    try { await submit(api); } catch (e) { error = e; }
    ok(error && error.code === 'INTERACTION_REQUIRED' && /iOS 系统版本/.test(error.message), id + ' old host hint');
    console.log('PASS ' + id + ' webview user agent');
  }
}
