export const meta = {
  id: '91porn',
  name: '91porn',
  version: '1.1.3',
  protocol: 1,
  description: '91porn：分类、搜索、详情、MP4 播放与账号登录。验证码在内置网页完成（需支持网页登录的新版 HGhub）；主站与 sp2026 镜像独立登录。',
  author: 'community',
  kind: 'source',
  mature: true,
  features: ['webview'],
  linkDomains: ['91porn.com', 'sp2026.com'],
  defaultHeaders: {
    Referer: 'https://91porn.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  },
  timeouts: { read: 20, playback: 30 },
};

const SITE = 'https://91porn.com';
const MIRROR = 'https://sp2026.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// 站点真实栏目（v.php 顶部导航，2026-11 实测）；「最近更新」= v.php 默认列表
const CATEGORIES = [
  { id: 'latest', label: '最近更新', q: '' },
  { id: 'ori', label: '91原创', q: 'category=ori&viewtype=basic' },
  { id: 'hot', label: '当前最热', q: 'category=hot&viewtype=basic' },
  { id: 'top', label: '本月最热', q: 'category=top&viewtype=basic' },
  { id: 'long', label: '10分钟以上', q: 'category=long&viewtype=basic' },
  { id: 'longer', label: '20分钟以上', q: 'category=longer&viewtype=basic' },
  { id: 'tf', label: '本月收藏', q: 'category=tf&viewtype=basic' },
  { id: 'rf', label: '最近加精', q: 'category=rf&viewtype=basic' },
  { id: 'hd', label: '高清', q: 'category=hd&viewtype=basic' },
  { id: 'topm', label: '每月最热', q: 'category=top&m=-1&viewtype=basic' },
  { id: 'md', label: '本月讨论', q: 'category=md&viewtype=basic' },
  { id: 'mf', label: '收藏最多', q: 'category=mf&viewtype=basic' },
];

export default function (hg) {
  // 主站若返回 403，自动切到已配置的 sp2026 镜像；报告 2026-11-27 实测主站 403、镜像 200。
  // endpoint.current 仍保留用户所选线路，自动切换只在本次插件实例内生效。
  let autoOrigin = '', accountOriginMem = '', accountEpoch = 0;
  const ACCOUNT_ORIGIN = '91porn:accountOrigin:v1';
  function knownOrigin(value) { return value === SITE || value === MIRROR; }
  async function accountOrigin() {
    // 这里只保存选中的账号站点，不读取/复制密码或宿主隔离 Cookie。
    if (!hg.storage || !hg.storage.get) return accountOriginMem;
    const saved = await hg.storage.get(ACCOUNT_ORIGIN);
    accountOriginMem = knownOrigin(saved) ? saved : '';
    return accountOriginMem;
  }
  function origin() {
    if (accountOriginMem) return accountOriginMem;
    if (autoOrigin) return autoOrigin;
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) return cur.url.replace(/\/$/, '');
    return SITE;
  }

  // 免责声明页只是一个链接，index.php / v.php 可直接访问；语言靠 Cookie language=cn_CN 切到简体中文标题。
  // 游客仍显式选择语言；登录后必须去掉显式 Cookie，否则会覆盖宿主的网页登录会话。
  function headers() {
    return { 'User-Agent': UA, Referer: origin() + '/' };
  }

  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  function sleep(ms) {
    return new Promise(function (r) { if (typeof setTimeout === 'function') setTimeout(r, ms); else r(); });
  }

  async function request(url, ctx, extra) {
    const saved = await accountOrigin();
    const target = new URL(url);
    const useAccount = (saved && target.origin === saved) || (extra && extra.account === true && knownOrigin(target.origin));
    const h = headers();
    if (useAccount) h['Accept-Language'] = 'zh-CN,zh;q=0.9,en;q=0.5';
    else h.Cookie = 'language=cn_CN';
    if (extra && extra.referer) h.Referer = extra.referer;
    if (extra && extra.contentType) h['Content-Type'] = extra.contentType;
    const req = {
      url,
      headers: h,
      responseType: 'text',
      timeoutMs: extra && extra.timeoutMs ? extra.timeoutMs : 15000,
      retry: extra && extra.retry !== undefined ? extra.retry : 1,
      credentials: useAccount ? 'include' : 'omit',
      maxBytes: 8 * 1024 * 1024,
      signal: ctx && ctx.signal,
    };
    if (extra && extra.body !== undefined) { req.method = 'POST'; req.body = extra.body; req.retry = 0; }
    return hg.http.fetch(req);
  }

  async function fetchHtml(url, ctx) {
    // 只对明确的站点故障换站；取消、认证、内容不存在不能借换线绕过去。
    let parsed;
    try { parsed = new URL(url); } catch (_) { return (await request(url, ctx)).data; }
    const known = [SITE, MIRROR];
    const loggedInOrigin = await accountOrigin();
    const source = loggedInOrigin && known.indexOf(parsed.origin) >= 0 ? loggedInOrigin : parsed.origin;
    if (known.indexOf(source) < 0) {
      const res = await request(url, ctx);
      if (!res.ok) fail('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）');
      return res.data;
    }
    // 登录状态按精确 origin 隔离；坏站不能静默降级到另一个站的游客页面。
    const candidates = loggedInOrigin ? [source] : [source].concat(known.filter(function (o) { return o !== source; }));
    let lastError;
    for (let i = 0; i < candidates.length; i++) {
      if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
      const base = candidates[i];
      try {
        // 每站最多 6 秒、不在坏站原地重试，给镜像及后续解析留出调用预算。
        const res = await request(base + parsed.pathname + parsed.search, ctx, { referer: base + '/', timeoutMs: 6000, retry: 0 });
        if (res.ok) {
          // 不把「200 的人机验证/空页」记成健康线路。
          const body = String(res.data || '');
          if (!body.trim() || /<title>\s*(?:Just a moment|Access denied)|cf-chl-|id=["']challenge-form/i.test(body)) {
            fail('UPSTREAM_ERROR', '站点返回了验证页或空页面');
          }
          autoOrigin = base;
          if (i && hg.log && hg.log.info) hg.log.info('主线路不可用，已自动切换到 ' + base);
          return res.data;
        }
        const retryable = [403, 408, 429].indexOf(res.status) >= 0 || res.status >= 500;
        if (!retryable) fail(res.status === 404 ? 'NOT_FOUND' : res.status === 401 ? 'AUTH_REQUIRED' : 'UPSTREAM_CHANGED', '页面请求失败（HTTP ' + res.status + '），不自动换站');
        fail('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）');
      } catch (e) {
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
        if (!e || ['NETWORK', 'TIMEOUT', 'UPSTREAM_ERROR'].indexOf(e.code) < 0) throw e;
        lastError = e;
      }
    }
    throw lastError;
  }

  function encodeUrl(u) { try { return encodeURI(decodeURI(u)); } catch (e) { return encodeURI(u); } }
  function absUrl(href) {
    if (!href) return '';
    href = String(href).replace(/&amp;/g, '&');
    if (/^https?:\/\//i.test(href)) return encodeUrl(href);
    if (href.startsWith('//')) return encodeUrl('https:' + href);
    const o = origin();
    return encodeUrl(href.startsWith('/') ? o + href : o + '/' + href);
  }

  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function viewkeyOf(s) {
    const m = String(s || '').match(/viewkey=([0-9a-zA-Z]+)/);
    if (m) return m[1];
    return /^[0-9a-zA-Z]+$/.test(String(s || '')) ? String(s) : '';
  }

  function videoUrl(vk) { return origin() + '/view_video.php?viewkey=' + vk; }

  // 去掉站点插入的零宽/变体选择符混淆字符
  function clean(t) { return String(t || '').replace(/[\uFE00-\uFE0F\u200B-\u200F\u2060\uFEFF]/g, '').replace(/\s+/g, ' ').trim(); }

  // 是否有下一页：只看分页条 .pagingnav 中是否存在 page=N+1 的链接（越界页站点会回落，不可按条目数判断）
  function hasNext(html, page) {
    const i = html.indexOf('class="pagingnav"');
    if (i < 0) return false;
    const block = html.slice(i, i + 4000);
    const re = /[?&;]page=(\d+)/g;
    let m;
    while ((m = re.exec(block))) if (parseInt(m[1], 10) === page + 1) return true;
    return false;
  }

  // 页面 <style> 里 display:none 的类（站点用它隐藏诱饵卡，类名会变，如 .col-lg-8 / .vh）
  function hiddenClasses(html) {
    const set = { 'col-lg-8': 1, vh: 1 };
    const re = /\.([A-Za-z][\w-]*)\s*\{\s*display\s*:\s*none/g;
    let m;
    while ((m = re.exec(html))) set[m[1]] = 1;
    return set;
  }

  // 越界页站点会回落到最后一页/第 1 页：分页条当前页（<span class="pagingnav">N</span>）与请求页不一致时视为无数据
  function pageMismatch(html, page) {
    if (page <= 1) return false;
    const m = html.match(/<span class="pagingnav">(\d+)<\/span>/);
    return !m || parseInt(m[1], 10) !== page;
  }

  function parseCards(html) {
    const hide = hiddenClasses(html);
    const doc = hg.html.parse(html);
    const items = [];
    const seen = {};
    const links = doc.select('a[href*="viewkey="]');   // 含 view_video_hd.php（高清栏目），统一用 viewkey 取 view_video.php
    for (let i = 0; i < links.length; i++) {
      const a = links[i];
      // 站点在列表里插入 .col-lg-8 / .vh 的隐藏诱饵卡（CSS display:none），跳过
      let hidden = false;
      for (let p = a.parent(), d = 0; p && d < 6; p = p.parent(), d++) {
        const cls = String(p.attr('class') || '').split(/\s+/);
        if (cls.some(function (c) { return hide[c]; })) { hidden = true; break; }
      }
      if (hidden) continue;
      const vk = viewkeyOf(a.attr('href'));
      if (!vk || seen[vk]) continue;
      const img = a.first('img');
      if (!img) continue;   // 只取带缩略图的卡片链接
      const tEl = a.first('bdi') || a.first('.video-title') || a.first('span.title');
      let title = clean(tEl ? tEl.text() : (a.attr('title') || ''));
      if (!title) continue;
      seen[vk] = 1;
      const item = { id: vk, title, type: 'movie' };
      const cover = img.attr('data-src') || img.attr('src');
      if (cover) item.cover = absUrl(cover);
      const dur = a.first('.duration');
      if (dur) { const note = dur.text().trim(); if (note) item.badge = note.slice(0, 8); }
      items.push(item);
    }
    return items;
  }

  function catQuery(id) {
    for (let i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].id === id) return CATEGORIES[i].q;
    return null;
  }

  async function listCategory(id, page, ctx) {
    const q = catQuery(id);
    if (q === null) fail('INVALID_ARGUMENT', '未知分类：' + id);
    let url = origin() + '/v.php';
    const qs = [];
    if (q) qs.push(q);
    if (page > 1) qs.push('page=' + page);
    if (qs.length) url += '?' + qs.join('&');
    const html = await fetchHtml(url, ctx);
    const items = pageMismatch(html, page) ? [] : parseCards(html);
    return { items, next: items.length && hasNext(html, page) ? String(page + 1) : null };
  }

  function decodeTitleBlock(html) {
    // 2026-11 起站点可能把标题用 hex/base64 + XOR 编码并在页面停留后才写回（m=0 时为明文）
    const m = html.match(/var m=(\d+),id="([^"]*)",at="([^"]*)",k="([^"]*)"/);
    if (!m || m[1] === '0' || !m[2]) return '';
    const mode = parseInt(m[1], 10), id = m[2], at = m[3], k = m[4];
    try {
      const doc = hg.html.parse(html);
      const el = doc.first('#' + id);
      const enc = el && el.attr(at);
      if (!enc || !k) return '';
      let bin = '';
      if (mode === 1) { for (let i = 0; i < enc.length; i += 2) bin += String.fromCharCode(parseInt(enc.substr(i, 2), 16)); }
      else {
        const src = mode === 2 ? enc.split('').reverse().join('') : enc;
        const bytes = hg.codec.base64Decode(src);
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        if (mode === 4) bin = bin.split('').reverse().join('');
      }
      const out = new Uint8Array(bin.length);
      for (let j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j) ^ k.charCodeAt(j % k.length);
      return clean(hg.codec.utf8Decode(out));
    } catch (e) { return ''; }
  }

  function parseTitle(html) {
    const dec = decodeTitleBlock(html);
    if (dec) return dec;
    const h = html.match(/<h4 class="login_register_header"[^>]*>([\s\S]*?)<\/h4>/);
    if (h) { const t = clean(h[1].replace(/<[^>]*>/g, '')); if (t) return t; }
    const t = html.match(/<title>([\s\S]*?)<\/title>/);
    return t ? clean(t[1]).replace(/\s*-\s*91porn\s*$/i, '') : '';
  }

  // 页面里的 vbF0=strencode2("%3c%73…") 实为 escape 编码的 <source src='…'>（strencode2 = unescape）
  function decodeStrencode(html) {
    const out = [];
    const re = /strencode2?\("([^"]+)"/g;
    let m;
    while ((m = re.exec(html))) {
      let s = '';
      try { s = decodeURIComponent(m[1]); } catch (e) { s = m[1].replace(/%([0-9a-fA-F]{2})/g, function (_, x) { return String.fromCharCode(parseInt(x, 16)); }); }
      const src = s.match(/src='([^']+)'/) || s.match(/src="([^"]+)"/);
      if (src && /\.(mp4|m3u8)/i.test(src[1])) out.push(src[1]);
    }
    return out;
  }

  async function vlkUrl(html, pageUrl, ctx) {
    const g = (html.match(/var vbG="([^"]+)"/) || [])[1];
    const t = (html.match(/vbGT="([^"]+)"/) || [])[1];
    if (!g || !t) return '';
    const body = JSON.stringify({
      g, t, ev: 'pointerdown', op: 2600 + Math.floor(Math.random() * 2000), mc: 8, tc: 0, sc: 1, kc: 0, wd: 0,
      gl: 'Apple GPU', sg: 0, nc: 0, pl: 5, lg: 2, ow: 1440, oh: 900, sw: 1440, sh: 900, tz: -480,
    });
    try {
      const res = await request(origin() + '/vlk.php', ctx, { body, referer: pageUrl, contentType: 'text/plain' });
      if (!res.ok) return '';
      const j = JSON.parse(String(res.data || '').trim());
      return j && typeof j.u === 'string' ? j.u : '';
    } catch (e) { if (e && ['CANCELLED', 'AUTH_REQUIRED', 'AUTH_EXPIRED', 'CONTENT_LOCKED'].indexOf(e.code) >= 0) throw e; return ''; }
  }

  // 游客可访问作品页，但新片播放器会被登录提示替换；不能报“解析器失效”。
  // 只检查可见正文，避免注释或脚本中的模板字符串误锁正常影片。
  function playbackRestriction(html) {
    const markup = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
    const visible = clean(markup.replace(/<[^>]*>/g, ' '));
    // 文案会随站点会话语言变化；限制提示块稳定地同时给出登录和注册链接。
    // 必须在同一个短的 <b> 块内出现，避免把页头登录和其他位置注册链接误合并。
    const loginGate = /<form\b[^>]*\bid\s*=\s*["']?loginForm(?=[\s"'>])/i.test(markup) ||
      Array.from(markup.matchAll(/<b\b[^>]*>((?:(?!<\/?b\b)[\s\S]){0,900})<\/b\s*>/gi)).some(function (m) {
        return /<a\b[^>]*\bhref\s*=\s*["']?[^>"'\s]*login\.php(?=[?\s"'>])/i.test(m[1]) &&
          /<a\b[^>]*\bhref\s*=\s*["']?[^>"'\s]*signup\.php(?=[?\s"'>])/i.test(m[1]);
      });
    if (loginGate || /最新视频仅限登录用户观看|游客可以观看\s*\d+\s*天前的视频|最新影片僅限登[錄入]用戶|遊客可以觀看\s*\d+\s*天前|new videos are for logged[- ]in members only|guests can watch videos older than\s+\d+\s+days/i.test(visible)) {
      return accountOriginMem ? '站点仍要求登录，请在插件账号中重新登录当前站点后重试' : '该新片仅限登录用户观看，请到插件账号登录；游客可观看发布满 3 天的影片';
    }
    return '';
  }

  function guessFormat(url) { return /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'progressive'; }

  // iOS/Safari 的硬件解码只支持 8 位 H.264；站内约 5% 的视频是 High 10（10 位），WebKit 直接报
  // MEDIA_ERR_SRC_NOT_SUPPORTED。读文件头前 4KB 里的 avcC（实测 60 部都在第 546~558 字节），profile_idc=110 即 10 位。
  // 探测失败（超时/网络）一律放行，宁可让播放器去试，也不误杀能播的视频。
  async function avcProfile(url, ctx) {
    try {
      const res = await hg.http.fetch({ url, headers: Object.assign({ Range: 'bytes=0-4095' }, streamHeaders()), responseType: 'bytes', timeoutMs: 6000, maxBytes: 64 * 1024, signal: ctx && ctx.signal });
      if (!res.ok && res.status !== 206) return 0;
      const b = res.data;
      for (let i = 0; i + 8 < b.length; i++) {
        if (b[i] === 0x61 && b[i + 1] === 0x76 && b[i + 2] === 0x63 && b[i + 3] === 0x43) return b[i + 5];   // 'avcC' 后：version, profile_idc
      }
    } catch (_) {}
    return 0;
  }

  function streamHeaders() {
    const h = headers();
    // 视频 CDN（nginx）对不带 Connection 头的 curl 类客户端会在 TLS 层断开；浏览器/AVPlayer 均带此头
    h.Connection = 'keep-alive';
    return h;
  }

  function accountState(html, base) {
    const doc = hg.html.parse(html);
    // 页面仍带登录表单时不能仅凭残留的退出链接宣称已登录。
    if (doc.first('form#loginForm')) return null;
    // 不能用 CLIPSHARE 是否存在来判登录：游客打开登录页时也会拿到它。
    // 必须由同源正文中的真实退出链接确认；脚本/注释中的样板不参与。
    const anchors = doc.select('a[href*="logout.php"], a[href*="login.php"]');
    for (let i = 0; i < anchors.length; i++) {
      let link;
      try { link = new URL(anchors[i].attr('href'), base + '/'); } catch (_) { continue; }
      if (link.origin === base && /^\/logout\.php\/?$/.test(link.pathname)) {
        return { id: base, name: '91porn 已登录', description: '账号站点：' + new URL(base).hostname + '；会话仅用于该站点' };
      }
    }
    if (doc.first('form#loginForm') || anchors.some(function (a) {
      try { const u = new URL(a.attr('href'), base + '/'); return u.origin === base && u.pathname === '/login.php'; } catch (_) { return false; }
    })) return null;
    fail('UPSTREAM_CHANGED', '无法确认站点登录状态，请勿把空白页或验证页当作登录成功');
  }

  async function readAccount(base, ctx) {
    const res = await request(base + '/index.php', ctx, { account: true, referer: base + '/', timeoutMs: 10000, retry: 0 });
    if (res.status === 401) return null;
    if (res.status === 429) fail('RATE_LIMITED', '查询账号过于频繁，请稍后再试');
    if (!res.ok) fail(res.status === 403 ? 'INTERACTION_REQUIRED' : 'UPSTREAM_ERROR', '站点账号页面暂不可用，请稍后重试或重新网页登录');
    if (res.url && new URL(res.url).origin !== base) fail('AUTH_INVALID', '账号确认页面发生跨站跳转，请在同一站点重新登录');
    return accountState(String(res.data || ''), base);
  }

  return {
    auth: {
      getMethods() {
        return { methods: [
          { id: 'web-mirror', label: '镜像站网页登录（sp2026.com，验证码在网页完成）' },
          { id: 'web-main', label: '主站网页登录（91porn.com）' },
        ], registerUrl: MIRROR + '/signup.php' };
      },
      async submit(params, ctx) {
        const id = params && params.methodId;
        const base = id === 'web-main' ? SITE : id === 'web-mirror' ? MIRROR : '';
        if (!base) fail('INVALID_ARGUMENT', '未知登录方式');
        if (!hg.env || !Array.isArray(hg.env.features) || hg.env.features.indexOf('webview') < 0 || !hg.webview || typeof hg.webview.open !== 'function') {
          fail('UNSUPPORTED', '当前 App 不支持内置网页登录，请安装带 iOS 登录入口的新版 HGhub；游客播放不受影响');
        }
        const epoch = ++accountEpoch;
        await hg.webview.open({ url: base + '/login.php', title: '91porn 登录 · ' + new URL(base).hostname,
          doneWhen: { urlPrefix: base + '/index.php', cookieNames: ['CLIPSHARE'] }, timeoutSec: 600 });
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '登录已取消');
        const user = await readAccount(base, ctx);
        if (epoch !== accountEpoch || (ctx && ctx.signal && ctx.signal.aborted)) fail('CANCELLED', '账号操作已更新，请重试');
        if (!user) fail('AUTH_INVALID', '站点尚未确认登录，请在网页完成用户名、密码及验证码后再点完成');
        // 确认成功后才改变正在使用的账号站点；取消不会改之前的选择。
        await hg.storage.set(ACCOUNT_ORIGIN, base);
        accountOriginMem = base; autoOrigin = '';
        return { status: 'ok', user: user };
      },
      async getProfile(params, ctx) {
        const epoch = accountEpoch;
        const base = await accountOrigin();
        if (!base) return null;
        const user = await readAccount(base, ctx);
        if (epoch !== accountEpoch) fail('CANCELLED', '账号操作已更新，请重试');
        if (user) return user;
        await hg.storage.delete(ACCOUNT_ORIGIN); accountOriginMem = ''; autoOrigin = '';
        fail('AUTH_EXPIRED', '91porn 登录已失效，请在插件账号中重新登录');
      },
      async logout(params, ctx) {
        accountEpoch++;
        const base = await accountOrigin();
        try {
          if (base) await request(base + '/logout.php', ctx, { account: true, referer: base + '/', timeoutMs: 5000, retry: 0 });
        } catch (_) { /* 站点离线也必须完成本地退出 */ }
        let cleanupError;
        for (const site of [SITE, MIRROR]) {
          try { await hg.cookies.clear({ url: site + '/' }); } catch (e) { cleanupError = cleanupError || e; }
        }
        try { await hg.storage.delete(ACCOUNT_ORIGIN); } catch (e) { cleanupError = cleanupError || e; }
        accountOriginMem = ''; autoOrigin = '';
        if (cleanupError) throw cleanupError;
      },
    },
    endpoints: {
      list() {
        return [
          { id: 'main', label: '主站 91porn.com', url: SITE },
          { id: 'sp2026', label: '镜像 sp2026.com', url: MIRROR },
        ];
      },
    },

    home: {
      async getSections(params, ctx) {
        const html = await fetchHtml(origin() + '/index.php', ctx);
        const sections = [{ id: 'featured', title: '精选推荐', layout: 'grid', items: parseCards(html) }];
        try {
          const hot = await listCategory('hot', 1, ctx);
          if (hot.items.length) sections.push({ id: 'hot', title: '当前最热', layout: 'grid', items: hot.items });
        } catch (e) { /* 次要分区失败不影响首页 */ }
        return { items: sections.filter(function (s) { return s.items.length; }), next: null };
      },
    },

    catalog: {
      async getCategories() {
        return CATEGORIES.map(function (c) { return { id: c.id, label: c.label }; });
      },
      async list(params, ctx) {
        const id = (params && params.categoryId) || 'latest';
        return listCategory(id, pageOf(params && params.cursor), ctx);
      },
    },

    search: {
      async search(params, ctx) {
        const q = params && params.query ? String(params.query).trim().slice(0, 22) : '';
        if (!q) return { items: [], next: null };
        const page = pageOf(params && params.cursor);
        let url = origin() + '/search_result.php?search_id=' + encodeURIComponent(q) + '&search_type=search_videos';
        if (page > 1) url += '&page=' + page;
        let html = '';
        // 非 VIP 搜索有频率限制（「搜索太频繁，请 1 秒后再试」），等待后重试
        for (let i = 0; i < 4; i++) {
          html = await fetchHtml(url, ctx);
          if (!/搜索太频繁|too\s+frequent/i.test(html)) break;
          if (i === 3) fail('RATE_LIMITED', '搜索过于频繁，请稍后再试', { retryable: true, retryAfterSec: 2 });
          await sleep(1500);
        }
        const items = pageMismatch(html, page) ? [] : parseCards(html);
        return { items, next: items.length && hasNext(html, page) ? String(page + 1) : null };
      },
    },

    media: {
      async getDetail(params, ctx) {
        const vk = viewkeyOf(params && params.id);
        if (!vk) fail('INVALID_ARGUMENT', '缺少作品 ID');
        const html = await fetchHtml(videoUrl(vk), ctx);
        const title = parseTitle(html) || vk;
        const restriction = playbackRestriction(html);
        const detail = {
          id: vk,
          title,
          type: 'movie',
          playlists: [{
            id: 'main',
            label: '默认',
            episodes: [{ id: vk, index: 1, episodeNumber: 1, label: '播放', ...(restriction ? { locked: true, lockReason: restriction } : {}) }],
          }],
        };
        const poster = html.match(/poster="([^"]+)"/);
        if (poster) detail.cover = absUrl(poster[1]);
        return detail;
      },

      async resolvePlayback(params, ctx) {
        const vk = viewkeyOf((params && (params.episodeId || params.mediaId)) || '');
        if (!vk) fail('INVALID_ARGUMENT', '缺少分集 ID');
        // 应用重启后先恢复账号站点，再构造页面 URL 和 /vlk.php 的同源 Referer。
        await accountOrigin();
        const pageUrl = videoUrl(vk);
        const html = await fetchHtml(pageUrl, ctx);
        const restriction = playbackRestriction(html);
        if (restriction) fail(accountOriginMem ? 'AUTH_EXPIRED' : 'AUTH_REQUIRED', restriction);
        // 没有播放器标记不是删除证据；只在站点明确写明下架或 HTTP 404 时返回 NOT_FOUND。
        if (/<title\b[^>]*>\s*(?:deleted|video not found|video has been removed|视频不存在|视频已删除)\s*<\/title\s*>/i.test(html)) {
          fail('NOT_FOUND', '站点明确标记该视频不存在或已删除');
        }
        const playerMarkup = /<(?:div|video)\b[^>]*(?:\bid\s*=\s*["']?player_one\b|\bclass\s*=\s*["'][^"']*\bvideo-container\b)/i.test(html);
        const urls = [];
        // 1) 真实地址：页面脚本在用户交互后 POST /vlk.php 取得（strencode 里的是带旧签名的兜底地址）
        const real = await vlkUrl(html, videoUrl(vk), ctx);
        if (real) urls.push(real);
        // 2) 兜底：strencode2(escape) 解码 + 注释里的 <source>
        const fb = decodeStrencode(html);
        for (let i = 0; i < fb.length; i++) if (urls.indexOf(fb[i]) < 0) urls.push(fb[i]);
        // 3) 最后兜底：<source>（多在 HTML 注释里，常为旧节点）
        const srcRe = /<source src=["']([^"']+\.(?:mp4|m3u8)[^"']*)["']/g;
        let m;
        if (!urls.length) while ((m = srcRe.exec(html))) if (urls.indexOf(m[1]) < 0) urls.push(m[1]);
        if (!urls.length) {
          const host = new URL(videoUrl(vk)).hostname;
          fail('UPSTREAM_CHANGED', '未取得播放地址（站点 ' + host + '；' +
            (accountOriginMem ? '已配置账号会话' : '游客模式') + '；' +
            (playerMarkup ? '有播放器标签但没有可用播放地址' : '页面未提供播放器标签或可用播放地址') + '）。尚无证据表明作品已删除');
        }
        const mp4 = absUrl(urls[0]);
        if (guessFormat(mp4) === 'progressive') {
          const profile = await avcProfile(mp4, ctx);
          if (profile === 110 || profile === 122 || profile === 244) {
            const e = new hg.PluginError('UNSUPPORTED', '这部视频是 10 位色深（H.264 ' + (profile === 110 ? 'High 10' : 'profile ' + profile) + '），iPhone 的播放器无法解码，站点也没有提供其它清晰度');
            throw e;
          }
        }
        return {
          streams: urls.map(function (u, i) {
            return { url: absUrl(u), kind: 'media', format: guessFormat(u), headers: streamHeaders(), label: '线路 ' + (i + 1) };
          }),
        };
      },
    },
  };
}
