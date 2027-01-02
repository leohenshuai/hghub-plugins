export const meta = {
  id: 'mrds',
  name: '每日大赛',
  version: '1.1.3',
  protocol: 1,
  description: '每日大赛（mrds.com，吃瓜站，含多条镜像线路可切换）：15 个栏目、搜索、详情与 HLS 播放。',
  author: 'community',
  kind: 'source',
  mature: true,
  features: ['webview'],
  linkDomains: ['mrds.com', 'mrds66.com', 'opukapynj.cc', 'mmgbaa.cn', 'gyezbp.cn', 'ohjzmm.cn'],
  defaultHeaders: {
    Referer: 'https://mrds.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },
  timeouts: { read: 20, playback: 30 },
  settings: [
    { key: 'iosVersion', type: 'text', label: 'iOS 系统版本', default: '16.3', placeholder: '16.3', description: '新版 App 网页验证后自动识别，无需填写。旧版需与手机“设置 > 通用 > 关于本机”一致。' },
  ],
};

const SITE = 'https://mrds.com';

// 前 12 个来自 Swift 项目，全部实测可用；czds/omjp/tgds 是站点「热门大赛」导航里的真实栏目（实测各 ~28 条），为新增
const CATEGORIES = [
  ['mrds', '每日大赛'], ['ztds', '主题大赛'], ['rstt', '热搜吃瓜'], ['xazd', '校园学生'],
  ['blyp', '必撸大赛'], ['fctg', '反差泄密'], ['mhds', '网红黑料'], ['lqdp', '猎奇重口'],
  ['jdsj', 'AV看片'], ['mxwh', '明星大赛'], ['smdh', '动漫之家'], ['dypd', '影视国漫'],
  ['czds', '寸止挑战'], ['omjp', '欧美精品'], ['tgds', '投稿原创'],
];


// 站点图片是加密的：路径含 /upload_01/ 等目录的，内容是 AES-128-CBC（与 911爆料网、黄果短剧同一套密钥，实测解出 JPEG）
const IMG_KEY_B64 = 'ZjVkOTY1ZGY3NTMzNjI3MA==';
const IMG_IV_B64 = 'OTdiNjAzOTRhYmMyZmJlMQ==';
function imgRef(url) {
  if (!url) return undefined;
  let path = '';
  try { path = new URL(url).pathname; } catch (_) { return url; }
  if (!/\/(upload_01|upload|uploads|xiao|hc237|upload-images)\//.test(path)) return url;
  return { url: url, transform: { type: 'aes-cbc', key: IMG_KEY_B64, iv: IMG_IV_B64, padding: 'pkcs7' } };
}

export default function (hg) {
  const ENDPOINT_URLS = [SITE, 'https://www.mrds66.com', 'https://capital.opukapynj.cc'];
  let activeOrigin = '';
  function origin() {
    if (activeOrigin) return activeOrigin;
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) return cur.url.replace(/\/$/, '');
    return SITE;
  }
  function fail(code, message, extra) { throw new hg.PluginError(code, message, extra); }
  // 站点的验证凭据绑定 User-Agent：必须与内置验证网页（WKWebView 默认标识）一致，否则凭据无效
  // 新版 HGhub 的网页验证会返回验证窗口的真实 User-Agent，持久化后优先使用；老宿主回退设置里的系统版本
  const WEBVIEW_UA = 'webviewUA';
  let webUA = null;
  async function loadUA() {
    if (webUA === null) webUA = (hg.storage && hg.storage.get && await hg.storage.get(WEBVIEW_UA)) || '';
  }
  async function saveUA(result) {
    webUA = (result && result.userAgent) || '';
    if (webUA) await hg.storage.set(WEBVIEW_UA, webUA);
    else await hg.storage.delete(WEBVIEW_UA);
  }
  function userAgent() {
    if (webUA) return webUA;
    const raw = String((hg.settings && hg.settings.get('iosVersion')) || '16.3').trim();
    const v = /^\d{1,2}(\.\d{1,2}){1,2}$/.test(raw) ? raw : '16.3';
    return 'Mozilla/5.0 (iPhone; CPU iPhone OS ' + v.replace(/\./g, '_') + ' like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
  }
  function headers() { return { 'User-Agent': userAgent(), Referer: origin() + '/' }; }
  function pageOf(c) { const n = parseInt(c || '1', 10); return Number.isFinite(n) && n > 0 ? n : 1; }
  function clean(t) { return String(t || '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
  function abs(u) {
    if (!u) return '';
    u = String(u).trim().replace(/&amp;/g, '&');
    if (u.startsWith('//')) u = 'https:' + u;
    else if (u.startsWith('/')) u = origin() + u;
    try { return encodeURI(decodeURI(u)); } catch (e) { return encodeURI(u); }
  }

  // 同一路径请求已声明的镜像，不拿首页 200 当作目标页面/视频可用。
  // 仅在本实例记住成功镜像，不修改宿主当前线路或持久设置。
  async function fetchHtml(url, ctx, allow404) {
    await loadUA();
    const deadline = Date.now() + 15000;
    const known = ENDPOINT_URLS.slice();
    const parsed = new URL(url);
    const candidates = [parsed.origin];
    if (known.indexOf(parsed.origin) >= 0) known.forEach(function (u) { if (candidates.indexOf(u) < 0) candidates.push(u); });
    let last;
    for (let i = 0; i < candidates.length; i++) {
      if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
      const left = deadline - Date.now();
      if (left <= 0) { last = new hg.PluginError('TIMEOUT', '镜像切换预算已用尽'); break; }
      const base = candidates[i];
      let res;
      try {
        res = await hg.http.fetch({ url: base + url.slice(parsed.origin.length),
          headers: Object.assign({}, headers(), { Referer: base + '/' }), responseType: 'text',
          timeoutMs: Math.min(6000, left), retry: 0, credentials: 'include', maxBytes: 6 * 1024 * 1024, signal: ctx && ctx.signal });
      } catch (e) {
        if (!e || ['NETWORK', 'TIMEOUT'].indexOf(e.code) < 0) throw e;
        last = e; continue;
      }
      if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
      if (res.status === 404) { if (allow404) return ''; fail('NOT_FOUND', '页面不存在'); }
      if (res.status === 401) fail('AUTH_REQUIRED', '页面需要登录');
      if (res.status === 429) fail('RATE_LIMITED', '站点请求过于频繁，请稍后重试');
      // 站点的浏览器检查页（403 或 200 的 Loading 页）：不在插件里代算校验值，交给内置网页完成
      if (/sessionStorage\.getItem\("mdchn"\)|document\.cookie="mdv="/.test(String(res.data || ''))) {
        fail('INTERACTION_REQUIRED', '站点要求浏览器验证：请到“每日大赛”插件设置里点“网页验证”，页面加载出内容后点完成');
      }
      if (res.status === 403 || res.status === 408 || res.status >= 500) {
        last = new hg.PluginError('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）'); continue;
      }
      if (!res.ok) fail('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）');
      const body = typeof res.data === 'string' ? res.data : '';
      const sample = body.slice(0, 65536);
      // 目标页面必须有本站内容标记；空页、停放页、200 验证页不晋升为当前镜像。
      const challenge = /cf-chl-|challenge-platform|<title>\s*(?:Just a moment|Attention Required)|Checking your browser|verify you are human/i.test(sample);
      const content = /class=["'][^"']*(?:dplayer|post-title|post-content|post-card|post-list|page-navigator)|<article\b/i.test(body)
        // 搜索零结果页没有任何文章标记，只有主题的空状态块
        || (parsed.pathname.indexOf('/search/') === 0 && /class=["']empty-state-block["']/.test(body));
      if (!body.trim() || challenge || !content) {
        last = new hg.PluginError('UPSTREAM_CHANGED', '镜像未返回可识别的目标内容页'); continue;
      }
      activeOrigin = base;
      return body;
    }
    throw last || new hg.PluginError('NETWORK', '所有已声明镜像均不可达');
  }

  // 下一页：分页条里存在 <li class="next">（越界页会 404，不能按条目数判断）
  function hasNext(html) {
    // 2027-01 起分页条带当前页/总页数；末页的 li.next 仍在但只剩禁用按钮
    const t = html.match(/data-current-page="(\d+)"\s+data-total-pages="(\d+)"/);
    if (t) return Number(t[1]) < Number(t[2]);
    const i = html.search(/class="page-navigator[ "]/);
    if (i < 0) return false;
    return /<li class="next">\s*<a\b/.test(html.slice(i, html.indexOf('</ul>', i)));
  }

  // 封面地址：2027-01 起放在 z-bg-loader-url，并有 itemprop="image" 的 meta；loadBannerDirect 是旧写法
  function coverOf(html) {
    const m = html.match(/<meta[^>]*\bitemprop="image"[^>]*\bcontent="([^"]+)"/)
      || html.match(/\bz-bg-loader-url="([^"]+)"/)
      || html.match(/loadBannerDirect\(\s*['"]([^'"]+)['"]/);
    return m ? imgRef(abs(m[1])) : undefined;
  }

  // 列表卡片：<article>…<a href="/archives/ID/">…loadBannerDirect('封面')…<h2 class="post-card-title">标题</h2>…
  // 广告卡是 <article class="ad-item">（外链），跳过
  function parseCards(html) {
    const parts = html.split('<article');
    const items = [], seen = {};
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i].split('</article>')[0];
      if (/^\s*class="ad-item"/.test(p)) continue;
      const a = p.match(/<a href="(?:https?:\/\/[^\/"]+)?\/archives\/(\d+)\/?"/);
      const t = p.match(/<h2 class="post-card-title"[^>]*>([\s\S]*?)<\/h2>/);
      if (!a || !t || seen[a[1]]) continue;
      const title = clean(t[1].replace(/<[^>]*>/g, ''));
      if (!title) continue;
      seen[a[1]] = 1;
      const it = { id: a[1], title, type: 'movie' };
      const cover = coverOf(p);
      if (cover) it.cover = cover;
      const sub = p.match(/<span>([^<]*)<\/span>\s*<\/div>/);
      if (sub && clean(sub[1])) it.subtitle = clean(sub[1]);
      items.push(it);
    }
    return items;
  }

  async function listUrl(url, page, ctx) {
    const html = await fetchHtml(url, ctx, page > 1);
    const items = html ? parseCards(html) : [];
    return { items, next: items.length && hasNext(html) ? String(page + 1) : null };
  }

  function dplayers(html) {
    const out = [];
    const re = /<div class="dplayer"[^>]*?data-config='([^']*)'/g;
    let m;
    while ((m = re.exec(html))) {
      try {
        const cfg = JSON.parse(m[1].replace(/&#039;/g, "'").replace(/&quot;/g, '"'));
        const u = cfg && cfg.video && cfg.video.url;
        if (u && /^https?:\/\//.test(u)) out.push({ url: u, type: cfg.video.type || '' });
      } catch (e) { /* 忽略损坏的配置 */ }
    }
    return out;
  }

  return {
    endpoints: {
      list() {
        return [
          { id: 'main', label: '主站 mrds.com', url: SITE },
          { id: 'mrds66', label: '线路 www.mrds66.com', url: 'https://www.mrds66.com' },
          { id: 'capital', label: '线路 capital.opukapynj.cc', url: 'https://capital.opukapynj.cc' },
        ];
      },
    },

    auth: {
      getMethods() {
        return { methods: [{ id: 'web-verify', label: '网页验证（无需账号）' }] };
      },
      async submit(params, ctx) {
        if (!params || params.methodId !== 'web-verify') fail('INVALID_ARGUMENT', '未知验证方式');
        const features = (hg.env && hg.env.features) || [];
        if (features.indexOf('webview') < 0 || features.indexOf('webview.manual-completion') < 0 || !hg.webview) {
          fail('UNSUPPORTED', '当前 App 版本不支持网页验证，请更新 HGhub');
        }
        const base = origin();
        const verified = await hg.webview.open({ url: base + '/', title: '等首页内容出现后点完成', doneWhen: { urlPrefix: base + '/', manual: true }, timeoutSec: 300 });
        await saveUA(verified);
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '验证已取消');
        try { await fetchHtml(base + '/', ctx); } catch (e) {
          if (e && e.code === 'INTERACTION_REQUIRED') fail('INTERACTION_REQUIRED', webUA ? '网页已打开，但站点没有认可这次验证，请重试或切换线路' : '网页已打开，但站点没有认可这次验证：请核对插件设置里的“iOS 系统版本”是否与手机一致，再重试');
          throw e;
        }
        await hg.storage.set('verified', base);
        return { status: 'ok', user: { id: base, name: '已完成网页验证', description: new URL(base).hostname } };
      },
      async getProfile() {
        const base = await hg.storage.get('verified');
        return base ? { id: base, name: '已完成网页验证', description: '仅保存站点验证会话' } : null;
      },
      async logout() {
        const base = await hg.storage.get('verified');
        if (base) await hg.cookies.clear({ url: base + '/' });
        await hg.storage.delete('verified');
      },
    },

    home: {
      async getSections(params, ctx) {
        const html = await fetchHtml(origin() + '/', ctx);
        const items = parseCards(html);
        if (!items.length) fail('UPSTREAM_CHANGED', '首页没有返回可识别的视频列表，可尝试切换线路');
        return { items: [{ id: 'latest', title: '最新大赛', layout: 'grid', items }], next: null };
      },
    },

    catalog: {
      async getCategories() { return CATEGORIES.map(function (c) { return { id: c[0], label: c[1] }; }); },
      async list(params, ctx) {
        const id = (params && params.categoryId) || 'mrds';
        if (!CATEGORIES.some(function (c) { return c[0] === id; })) fail('INVALID_ARGUMENT', '未知分类：' + id);
        const page = pageOf(params && params.cursor);
        return listUrl(origin() + '/category/' + id + '/' + (page > 1 ? page + '/' : ''), page, ctx);
      },
    },

    search: {
      async search(params, ctx) {
        const q = params && params.query ? String(params.query).trim() : '';
        if (!q) return { items: [], next: null };
        const page = pageOf(params && params.cursor);
        return listUrl(origin() + '/search/' + encodeURIComponent(q) + '/' + (page > 1 ? page + '/' : ''), page, ctx);
      },
    },

    media: {
      async getDetail(params, ctx) {
        const id = String((params && params.id) || '').replace(/\D/g, '');
        if (!id) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const html = await fetchHtml(origin() + '/archives/' + id + '/', ctx);
        const doc = hg.html.parse(html);
        const h1 = doc.first('h1.post-title');
        const og = doc.first('meta[property="og:title"]');
        const title = clean((h1 && h1.text()) || (og && og.attr('content')) || id);
        const n = Math.max(1, dplayers(html).length);
        const eps = [];
        for (let i = 0; i < n; i++) eps.push({ id: id + ':' + i, index: i + 1, episodeNumber: i + 1, label: n > 1 ? '视频 ' + (i + 1) : '播放' });
        const detail = { id, title, type: 'movie', playlists: [{ id: 'main', label: '默认', episodes: eps }] };
        const imgs = html.match(/data-xkrkllgl="([^"]+)"/);
        const cover = coverOf(html) || (imgs && imgRef(abs(imgs[1])));
        if (cover) detail.cover = cover;
        return detail;
      },

      async resolvePlayback(params, ctx) {
        const eid = String((params && (params.episodeId || params.mediaId)) || '');
        const mm = eid.match(/^(\d+)(?::(\d+))?$/);
        if (!mm) fail('INVALID_ARGUMENT', '缺少分集 ID');
        const idx = mm[2] ? parseInt(mm[2], 10) : 0;
        const html = await fetchHtml(origin() + '/archives/' + mm[1] + '/', ctx);
        const list = dplayers(html);
        if (!list.length) fail('UNSUPPORTED', '该文章没有视频（可能是纯图文帖）');
        const v = list[idx] || list[0];
        // 签名 URL（auth_key）有时效，每次现取；CDN 校验 Referer
        return { streams: [{ url: abs(v.url), kind: 'media', format: /m3u8/i.test(v.url + v.type) ? 'hls' : 'progressive', headers: headers(), label: '默认' }] };
      },
    },
  };
}
