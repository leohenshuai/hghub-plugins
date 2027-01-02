export const meta = {
  id: '91porn',
  name: '91porn',
  version: '1.1.12',
  protocol: 1,
  description: '91porn：分类、搜索、详情、MP4 播放与账号登录。验证码在内置网页完成（需支持网页登录的新版 HGhub）；主站与 sp2026 镜像独立登录。',
  author: 'community',
  kind: 'source',
  mature: true,
  features: ['webview'],
  linkDomains: ['91porn.com', 'sp2026.com'],
  defaultHeaders: {
    Referer: 'https://91porn.com/',
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  },
  timeouts: { read: 20, playback: 30 },
  settings: [
    { key: 'iosVersion', type: 'text', label: 'iOS 系统版本', default: '16.3', placeholder: '16.3', description: '新版 App 网页验证后自动识别，无需填写。旧版需与手机“设置 > 通用 > 关于本机”一致。' },
  ],
};

const SITE = 'https://91porn.com';
const MIRROR = 'https://sp2026.com';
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
  // 网络、上游故障可切换；游客遇到人工验证时改走镜像，每站只试一次。登录账号不换站，限流不换站。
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
  // 验证结果绑定完整 User-Agent，必须与宿主验证窗口（WKWebView 默认值）一致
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

  function requireInteraction(res) {
    const html = String(res.data || '');
    if (/<title[^>]*>\s*(?:Just a moment|安全验证|Attention Required!|Access denied)|cf-chl-|id=["']challenge-form|\/cdn-cgi\/challenge-platform/i.test(html)) {
      fail('INTERACTION_REQUIRED', '站点需要人工验证。请从插件账号打开同站网页登录，完成验证、登录后重试分类。');
    }
  }

  function fail(code, message, extra) {
    throw new hg.PluginError(code, message, extra);
  }

  function sleep(ms) {
    return new Promise(function (r) { if (typeof setTimeout === 'function') setTimeout(r, ms); else r(); });
  }

  async function request(url, ctx, extra) {
    const saved = await accountOrigin();
    await loadUA();
    const target = new URL(url);
    // guest:true 强制匿名会话（不注入宿主账号 Cookie），用于额度耗尽后的 7 天外降级
    const forceGuest = !!(extra && extra.guest === true);
    const useAccount = !forceGuest && ((saved && target.origin === saved) || (extra && extra.account === true && knownOrigin(target.origin)));
    const build = function () {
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
      return req;
    };
    const res = await hg.http.fetch(build());
    if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
    if (res.status === 403 || res.ok) requireInteraction(res);
    return res;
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
    let lastError, gateError;
    for (let i = 0; i < candidates.length; i++) {
      if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
      const base = candidates[i];
      try {
        // 每站最多 6 秒、不在坏站原地重试，给镜像及后续解析留出调用预算。
        const res = await request(base + parsed.pathname + parsed.search, ctx, { referer: base + '/', timeoutMs: 6000, retry: 0 });
        if (res.status === 403) fail('INTERACTION_REQUIRED', '站点拒绝访问（HTTP 403），请检查该站访问权限或从插件账号重新网页登录。');
        if (res.status === 429) fail('RATE_LIMITED', '站点请求过于频繁，请稍后重试');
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
        const retryable = res.status === 408 || res.status >= 500;
        if (!retryable) fail(res.status === 404 ? 'NOT_FOUND' : res.status === 401 ? 'AUTH_REQUIRED' : 'UPSTREAM_CHANGED', '页面请求失败（HTTP ' + res.status + '），不自动换站');
        fail('UPSTREAM_ERROR', '页面暂时不可用（HTTP ' + res.status + '）');
      } catch (e) {
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
        if (!e || ['NETWORK', 'TIMEOUT', 'UPSTREAM_ERROR', 'INTERACTION_REQUIRED'].indexOf(e.code) < 0) throw e;
        if (e.code === 'INTERACTION_REQUIRED') gateError = gateError || e;
        lastError = e;
      }
    }
    throw gateError || lastError;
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

  async function vlkUrl(html, pageUrl, ctx, opts) {
    const g = (html.match(/var vbG="([^"]+)"/) || [])[1];
    const t = (html.match(/vbGT="([^"]+)"/) || [])[1];
    if (!g || !t) return '';
    const body = JSON.stringify({
      g, t, ev: 'pointerdown', op: 2600 + Math.floor(Math.random() * 2000), mc: 8, tc: 0, sc: 1, kc: 0, wd: 0,
      gl: 'Apple GPU', sg: 0, nc: 0, pl: 5, lg: 2, ow: 1440, oh: 900, sw: 1440, sh: 900, tz: -480,
    });
    try {
      const res = await request(((opts && opts.base) || origin()) + '/vlk.php', ctx, {
        body, referer: pageUrl, contentType: 'text/plain', guest: !!(opts && opts.guest),
      });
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

  // ---- 账号每日额度：注册未满 7 天的账号每天最多看 10 个「最新视频」，服务端按账号计数、0 点重置 ----
  // 该限制只拦最新片；发布满 7 天的作品走游客线路即可，不消耗任何额度。
  const QUOTA_KEY = '91porn:quota:v1';
  const URL_CACHE_KEY = '91porn:urlcache:v1';
  const URL_CACHE_TTL = 2 * 60 * 60 * 1000;
  const DEFAULT_LIMIT = 10;

  function localDayKey() {
    const d = new Date();
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function msToMidnight() {
    const now = new Date();
    const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0);
    return Math.max(60, Math.round((mid.getTime() - now.getTime()) / 1000));
  }

  async function readJson(key, def) {
    if (!hg.storage || !hg.storage.get) return def;
    try {
      const v = await hg.storage.get(key);
      if (v === undefined || v === null || v === '') return def;
      return typeof v === 'string' ? JSON.parse(v) : v;
    } catch (e) { return def; }
  }

  async function writeJson(key, value) {
    if (!hg.storage || !hg.storage.set) return;
    try { await hg.storage.set(key, value); } catch (e) {}
  }

  async function quotaState() {
    const today = localDayKey();
    const st = await readJson(QUOTA_KEY, null);
    if (!st || st.day !== today) return { day: today, used: 0, limit: DEFAULT_LIMIT };
    return { day: st.day, used: st.used || 0, limit: st.limit || DEFAULT_LIMIT };
  }

  async function quotaAdd(n) {
    const st = await quotaState();
    st.used = Math.min(st.limit, (st.used || 0) + (n || 1));
    await writeJson(QUOTA_KEY, st);
    return st;
  }

  // 只认「注册未满 7 天 / 每日 10 个最新视频 / 今日已达上限」这一组文案；
  // 不能和「游客仅限登录」混为一谈，否则会把限额错误地提示成需要重登。
  function quotaGate(html) {
    const markup = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
    const visible = clean(markup.replace(/<[^>]*>/g, ' '));
    // 文案可能不带「最新视频」四个字（如「今日观看次数已用完」「注册满 7 天后解除」），
    // 因此按「7 天 + 额度语义」组合判定，而不是死等某一个短语。
    const day = /(^|[^0-9])7\s*天|七[天日]|7\s*days?/i.test(visible);
    const quotaWord = /上限|限额|次数|额度|配额|limit|quota|maximum|reached/i.test(visible);
    const regWord = /注册|註冊|register|account created|joined/i.test(visible);
    const newest = /最新视频|最新影片|new videos?|newest videos?/i.test(visible);
    const strong = /今日(?:的)?观看次数已(?:用完|达上限|達上限)|今日(?:观看)?次数已用完|今日免费观看次数|今日免费次数已用完|you have reached (?:your )?daily (?:limit|quota)/i.test(visible) ||
      /注册(?:时间)?未满\s*7\s*天|注册未满七[天日]|注册不足\s*7\s*天|每日最多(?:可)?观看\s*\d+|每天最多(?:可)?观看\s*\d+|今日(?:观看)?已达上限|今日观看次数已(?:用完|達上限)|registered (?:for )?(?:less|fewer) than 7 days|up to \d+ (?:new )?videos? (?:per|each|a) day|daily (?:limit|quota)/i.test(visible) ||
      /註冊(?:時間)?未滿\s*7\s*天|每日最多(?:可)?觀看\s*\d+/i.test(visible);
    const combo = day && quotaWord && (regWord || newest);
    if (!strong && !combo) return null;
    const m = visible.match(/(\d{1,3})\s*个?(?:最新)?(?:视频|影片)/) ||
      visible.match(/(\d{1,3})\s*(?:new )?videos?/i) ||
      visible.match(/(?:上限|限额|额度)[^0-9]{0,6}(\d{1,3})/);
    const limit = m ? Math.max(1, Math.min(200, parseInt(m[1], 10))) : DEFAULT_LIMIT;
    return { limit: limit, text: visible.slice(0, 200) };
  }

  // 页面可见正文摘要：用于「既不是游客门也不是已知额度页」的第三种结构取证。
  // 去掉标签/脚本/注释和 http(s) 地址，避免把签名或账号相关串带进日志。
  function visibleText(html, n) {
    const markup = String(html || '').replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<[^>]*>/g, ' ');
    return clean(markup).replace(/https?:\/\/\S+/gi, '[url]').slice(0, n || 120);
  }

  // 账号门（与额度、游客门都不同）：站点明确要求「邮箱验证后才能进行下一步操作」。
  // 这种状态下账号能登录、能改设置，但任何作品页都不输出播放器——不是片子没了，也不是额度。
  function verifyGate(html) {
    const visible = visibleText(html, 600);
    if (!visible) return '';
    if (/邮箱验证|郵箱驗證|邮件验证|電郵驗證|email verification|verify your email/i.test(visible) &&
      /进行下一步|下一步操作|才能|验证发送到|已发送|verification (?:link|email) (?:has been )?sent|before you can/i.test(visible)) {
      return '账号需要完成邮箱验证：站点提示「你需要邮箱验证才能进行下一步操作」。到注册邮箱点开验证链接后即可正常播放；未验证状态下任何作品都不会给播放器。';
    }
    return '';
  }

  // 结构指纹：用来区分「页面被换成提示页」和「页面正常但播放器缺块」。
  // 只输出计数/类名/长度，不含正文凭据。
  function shapeOf(html, res) {
    const h = String(html || '');
    const cls = [];
    const re = /<div\b[^>]*\bclass\s*=\s*["']([^"']{0,80})["']/gi;
    let m;
    while ((m = re.exec(h)) && cls.length < 12) {
      if (/notice|alert|warn|error|tip|msg|gate|verify|limit|mask/i.test(m[1])) cls.push(m[1].trim());
    }
    return '字节 ' + h.length +
      '｜player_one ' + (/\bid=["']?player_one/.test(h) ? 1 : 0) +
      '｜vbG ' + (/var vbG=/.test(h) ? 1 : 0) +
      '｜source ' + (/<source\s+src=["']https?:/i.test(h) ? 1 : 0) +
      '｜vstat ' + (/vstat\.php/.test(h) ? 1 : 0) +
      '｜loginForm ' + (/\bid=["']?loginForm/.test(h) ? 1 : 0) +
      '｜提示类名 ' + (cls.length ? cls.join(',') : '无') +
      (res && res.url ? '｜落地 ' + String(res.url).replace(/\/\/.*?([\/?#]|$)/, '//…$1') : '');
  }

  function hasPlayer(html) {
    return /<(?:div|video)\b[^>]*(?:\bid\s*=\s*["']?player_one\b|\bclass\s*=\s*["'][^"']*\bvideo-container\b)/i.test(html) ||
      /var vbG="/.test(html) || /<source\s+src=["']https?:[^"']+\.(?:mp4|m3u8)/i.test(html);
  }

  function failQuota(st, guestBlocked) {
    const left = Math.max(0, (st.limit || DEFAULT_LIMIT) - (st.used || 0));
    const msg = '站点按账号限流：注册未满 7 天的账号每天最多观看 ' + (st.limit || DEFAULT_LIMIT) +
      ' 个最新视频，今日额度已用完（本地记录 ' + (st.used || 0) + '/' + (st.limit || DEFAULT_LIMIT) +
      (left === 0 ? '' : '，剩余 ' + left) + '）。' +
      (guestBlocked ? '该片发布不足 7 天，游客线路同样受限。' : '') +
      '发布满 7 天的影片不受限制，可直接观看；额度每天 0 点重置，账号注册满 7 天后自动解除。';
    fail('CONTENT_LOCKED', msg, {
      retryable: false,
      retryAfterSec: msToMidnight(),
      quota: { limit: st.limit || DEFAULT_LIMIT, used: st.used || 0, day: st.day },
    });
  }

  // 游客会话：不带宿主账号 Cookie。7 天前的作品游客能直接播，也就不占用账号额度。
  async function guestHtml(url, ctx) {
    const known = [SITE, MIRROR];
    let parsed;
    try { parsed = new URL(url); } catch (_) { parsed = null; }
    const bases = parsed ? [parsed.origin].concat(known.filter(function (o) { return o !== parsed.origin; })) : known;
    let last = null;
    for (let i = 0; i < bases.length; i++) {
      try {
        const res = await request(bases[i] + (parsed ? parsed.pathname + parsed.search : ''), ctx, {
          guest: true, referer: bases[i] + '/', timeoutMs: 6000, retry: 0,
        });
        if (!res.ok) { last = res.status; continue; }
        const body = String(res.data || '');
        if (!body.trim()) { last = 0; continue; }
        return { html: body, base: bases[i] };
      } catch (e) {
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
        if (e && ['CANCELLED'].indexOf(e.code) >= 0) throw e;
        last = e && e.code;
      }
    }
    return null;
  }

  async function cachedUrl(vk) {
    const map = await readJson(URL_CACHE_KEY, {});
    const e = map[vk];
    if (!e || !e.url || !e.exp || e.exp < Date.now()) return '';
    return e.url;
  }

  async function cacheUrl(vk, url) {
    const map = await readJson(URL_CACHE_KEY, {});
    const now = Date.now();
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) if (!map[keys[i]] || map[keys[i]].exp < now) delete map[keys[i]];
    map[vk] = { url: url, exp: now + URL_CACHE_TTL };
    await writeJson(URL_CACHE_KEY, map);
  }

  function guessFormat(url) { return /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'progressive'; }

  // 只读有界 MP4 元数据；不在任意字节中搜索 avcC（mdat/字幕也可能含同名文本）。
  function mp4Codec(b) {
    function u32(p) { return b[p] * 16777216 + b[p + 1] * 65536 + b[p + 2] * 256 + b[p + 3]; }
    function tag(p) { return String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]); }
    function spsDepth(p, end, profile) {
      if (end - p < 5 || (b[p] & 31) !== 7 || b[p + 1] !== profile) return null;
      const rbsp = [];
      for (let i = p + 1, zeros = 0; i < end; i++) {
        const v = b[i];
        if (zeros >= 2 && v === 3) { zeros = 0; continue; }
        rbsp.push(v); zeros = v === 0 ? zeros + 1 : 0;
      }
      let bit = 24;
      function read() { if (bit >= rbsp.length * 8) throw Error('short SPS'); return (rbsp[bit >> 3] >> (7 - (bit++ & 7))) & 1; }
      function ue() { let n = 0; while (!read()) { if (++n > 24) throw Error('invalid SPS'); } let v = 1; while (n--) v = v * 2 + read(); return v - 1; }
      try {
        ue(); // seq_parameter_set_id
        if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].indexOf(profile) < 0) return 8;
        const chroma = ue(); if (chroma > 3) return null;
        if (chroma === 3) read();
        const luma = ue(), chromaDepth = ue();
        return luma <= 6 && chromaDepth <= 6 ? 8 + Math.max(luma, chromaDepth) : null;
      } catch (_) { return null; }
    }
    function walk(start, end, path) {
      for (let p = start; p + 8 <= end;) {
        let size = u32(p), head = 8;
        const type = tag(p + 4);
        if (size === 1) {
          if (p + 16 > end) break;
          size = u32(p + 8) * 4294967296 + u32(p + 12); head = 16;
          if (!Number.isSafeInteger(size)) break;
        } else if (size === 0) size = end - p;
        if (size < head) break;
        const stop = p + size, available = Math.min(stop, end), data = p + head;
        const next = { '': 'moov', moov: 'trak', trak: 'mdia', mdia: 'minf', minf: 'stbl', stbl: 'stsd' }[path];
        let found = null;
        if (type === next) found = walk(data + (type === 'stsd' ? 8 : 0), available, type);
        else if (path === 'stsd' && ['avc1', 'avc3', 'hvc1', 'hev1'].indexOf(type) >= 0 && data + 78 <= available) {
          found = walk(data + 78, available, type);
        } else if ((path === 'hvc1' || path === 'hev1') && type === 'hvcC' && stop <= end && size >= head + 23 && b[data] === 1) {
          found = { codec: 'hevc' };
        } else if ((path === 'avc1' || path === 'avc3') && type === 'avcC' && stop <= end && size >= head + 7 && b[data] === 1 && (b[data + 4] & 252) === 252 && (b[data + 5] & 224) === 224) {
          const profile = b[data + 1], count = b[data + 5] & 31;
          let q = data + 6, depth = null, valid = count > 0;
          for (let i = 0; i < count && valid; i++) {
            if (q + 2 > stop) { valid = false; break; }
            const n = b[q] * 256 + b[q + 1]; q += 2;
            if (!n || q + n > stop) { valid = false; break; }
            const d = spsDepth(q, q + n, profile);
            if (d !== null) depth = depth === null ? d : Math.max(depth, d);
            q += n;
          }
          if (valid && q < stop) {
            const pps = b[q++]; valid = pps > 0;
            for (let i = 0; i < pps && valid; i++) {
              if (q + 2 > stop) { valid = false; break; }
              const n = b[q] * 256 + b[q + 1]; q += 2;
              if (!n || q + n > stop) valid = false;
              q += n;
            }
            if (valid) found = { codec: 'h264', profile: profile, depth: depth };
          }
        }
        if (found) return found;
        if (stop > end) break;
        p = stop;
      }
      return null;
    }
    return walk(0, b.length, '');
  }

  // 固定字段的本地诊断：不记录 URL、请求头、正文、账号或原始异常消息。
  // 使用宿主现成插件日志/诊断导出，用户可在本人已登录 App 内重试原条目后导出。
  function codecDiagnostic(stage, fields) {
    if (hg.log && hg.log.info) hg.log.info('91codec20 ' + JSON.stringify(Object.assign({ stage: stage }, fields)));
  }

  async function probeCodec(url, ctx) {
    if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
    const remaining = ctx && typeof ctx.deadline === 'number' ? ctx.deadline - Date.now() : 6000;
    if (remaining <= 0) fail('TIMEOUT', '播放解析已超时');
    const res = await hg.http.fetch({ url, headers: Object.assign({ Range: 'bytes=0-65535' }, streamHeaders()), responseType: 'bytes', timeoutMs: Math.min(6000, remaining), retry: 0, maxBytes: 65536, signal: ctx && ctx.signal });
    if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '调用已取消');
    if (!res.ok) fail(res.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_ERROR', '视频头部请求失败（HTTP ' + res.status + '），请稍后重试');
    // 未从字节零开始的部分响应不能按文件头解释。
    const range = res.headers && res.headers['content-range'];
    if (res.status === 206 && range && !/^bytes 0-\d+\/\d+$/i.test(range)) fail('UPSTREAM_ERROR', '视频头部范围响应不正确，请重试');
    const info = mp4Codec(res.data);
    codecDiagnostic('head', { status: res.status, bytes: res.data.length, codec: info ? info.codec : 'unknown', profile: info && info.profile || null, depth: info && info.depth || null });
    return info;
  }

  async function selectStreams(urls, params, ctx, asGuest) {
    const usable = [], unknown = [];
    let blocked = null, probeError = null;
    const codecs = params && params.codecs || hg.env && hg.env.media && hg.env.media.codecs || [];
    codecDiagnostic('candidates', { count: urls.length, limit: Math.min(urls.length, 4), h264: codecs.indexOf('h264') >= 0, hevc: codecs.indexOf('hevc') >= 0 });
    // 最多四个公开候选、每个最多 64 KiB；不猜测路径或请求受限高清页。
    for (let i = 0; i < Math.min(urls.length, 4); i++) {
      const u = absUrl(urls[i]), format = guessFormat(u);
      let info = null;
      if (format === 'progressive') {
        try { info = await probeCodec(u, ctx); }
        catch (e) {
          codecDiagnostic('probe-error', { candidate: i + 1, code: e && ['NETWORK', 'UPSTREAM_ERROR', 'TIMEOUT', 'CANCELLED', 'RATE_LIMITED', 'UNSUPPORTED', 'INVALID_ARGUMENT'].indexOf(e.code) >= 0 ? e.code : 'INTERNAL' });
          if (!e || ['NETWORK', 'UPSTREAM_ERROR'].indexOf(e.code) < 0) throw e;
          probeError = probeError || e;
          continue;
        }
      }
      const incompatible = info && (info.codec === 'hevc' ? codecs.indexOf('hevc') < 0 :
        [110, 122, 244].indexOf(info.profile) >= 0 || info.depth > 8);
      codecDiagnostic('candidate', { candidate: i + 1, format: format, codec: info ? info.codec : 'unknown', profile: info && info.profile || null, depth: info && info.depth || null, decision: incompatible ? 'blocked' : info ? 'metadata' : 'unverified' });
      if (incompatible) { blocked = blocked || info; continue; }
      const stream = { url: u, kind: 'media', format: format, headers: streamHeaders(), label: (asGuest ? '游客线路' : '线路') + ' ' + (i + 1) };
      if (info) stream.codec = info.codec;
      const confirmed = info && (info.codec === 'hevc' || info.depth === 8 && [66, 77, 88, 100].indexOf(info.profile) >= 0);
      (confirmed ? usable : unknown).push(stream);
      // 首个已验证兼容候选即足够；其余旧签名不应拖慢或破坏正常首播。
      if (usable.length) break;
    }
    codecDiagnostic('selection', { confirmed: usable.length, unknown: unknown.length, blocked: !!blocked, probeError: !!probeError, outcome: usable.length ? 'confirmed' : unknown.length ? 'unverified' : probeError ? 'probe-error' : 'unsupported' });
    if (usable.length) return usable;
    // 不把另一条已知坏地址的结论传给未知候选；按原有未知媒体路径交播放器尝试。
    // NETWORK/UPSTREAM_ERROR 仅在没有可返回候选时传播；取消/超时/权限等早已原样终止。
    if (unknown.length) return unknown;
    if (probeError) throw probeError;
    if (blocked) {
      const name = blocked.codec === 'hevc' ? 'HEVC' : 'H.264 ' + (blocked.profile === 110 ? 'High 10' : 'profile ' + blocked.profile);
      fail('UNSUPPORTED', '当前内置播放路径不支持此视频的 ' + name + (blocked.depth ? '（' + blocked.depth + ' 位）' : '') + '。已检查的公开地址中未找到已确认兼容的版本；可在站点查看是否有获准访问的 H.264 8 位或 HEVC 版本，或在播放设置中换源。重试同一地址不能改变编码');
    }
    fail('UPSTREAM_CHANGED', '未取得可用播放地址');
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

  const api = {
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
        const manual = hg.env.features.includes('webview.manual-completion');
        const doneWhen = { urlPrefix: base + '/index.php', cookieNames: ['CLIPSHARE'] };
        if (manual) doneWhen.manual = true;
        const verified = await hg.webview.open({ url: base + '/login.php', title: manual ? '临时窗口：重新登录并完成验证后点完成' : '91porn 登录 · ' + new URL(base).hostname,
          doneWhen, timeoutSec: 600 });
        await saveUA(verified);
        if (ctx && ctx.signal && ctx.signal.aborted) fail('CANCELLED', '登录已取消');
        let user;
        try { user = await readAccount(base, ctx); } catch (e) {
          if (!e || e.code !== 'INTERACTION_REQUIRED') throw e;
          fail('INTERACTION_REQUIRED', webUA ? '网页已完成，但站点没有接受验证结果。请重试，或改用镜像站登录' : '网页已完成，但站点没有接受验证结果。请核对插件设置里的“iOS 系统版本”与手机一致后重试，或改用镜像站登录');
        }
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
        const verify = accountOriginMem ? verifyGate(html) : '';
        const quota = !verify && accountOriginMem ? quotaGate(html) : null;
        // 邮箱验证/账号额度只说明账号页受限，游客获准的旧片仍可能可播。
        // locked 会让宿主禁用按钮并跳过 resolvePlayback，因此这些门禁必须延后到
        // 解析阶段：先尝试既有游客线路，失败时仍返回明确的账号门禁错误。
        // 没有可恢复账号门禁的明确登录限制保持锁定，不改变站点访问权限。
        const lockReason = verify || quota ? '' : playbackRestriction(html);
        const detail = {
          id: vk,
          title,
          type: 'movie',
          playlists: [{
            id: 'main',
            label: '默认',
            episodes: [{ id: vk, index: 1, episodeNumber: 1, label: '播放', ...(lockReason ? { locked: true, lockReason: lockReason } : {}) }],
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
        // 0) 两小时内解析过的地址直接复用：不重开作品页，也就不会再消耗账号当日额度（只存地址，不存 Cookie）
        const cached = await cachedUrl(vk);
        if (cached && (!params || params.reason !== 'refresh')) {
          try {
            const streams = await selectStreams([cached], params, ctx, false);
            return { streams: streams };
          } catch (e) {
            // 旧缓存不能绕过校验；已知不兼容时重新读取公开候选，不反复交给播放器。
            if (!e || e.code !== 'UNSUPPORTED') throw e;
          }
        }
        let html = await fetchHtml(pageUrl, ctx);
        const verify = accountOriginMem ? verifyGate(html) : '';
        const quota = !verify && accountOriginMem ? quotaGate(html) : null;
        const restriction = playbackRestriction(html);
        if (restriction && !quota && !verify) fail(accountOriginMem ? 'AUTH_EXPIRED' : 'AUTH_REQUIRED', restriction);
        let asGuest = false, guestBase = '';
        if (verify) {
          // 未验证账号拿不到播放器，但游客线路对 7 天外的作品仍然有效——先试一次再报错。
          const gh = await guestHtml(pageUrl, ctx);
          if (gh && !verifyGate(gh.html) && !quotaGate(gh.html) && !playbackRestriction(gh.html) && hasPlayer(gh.html)) {
            html = gh.html; guestBase = gh.base; asGuest = true;
            if (hg.log && hg.log.info) hg.log.info('账号未完成邮箱验证，已改走游客线路播放');
          } else {
            fail('INTERACTION_REQUIRED', verify, { retryable: false });
          }
        } else if (quota) {
          const st = await quotaState();
          // 额度用完先换游客会话重取一次：发布满 7 天的作品游客能直接播，不占任何账号额度。
          const gh = await guestHtml(pageUrl, ctx);
          if (gh && !quotaGate(gh.html) && !playbackRestriction(gh.html) && hasPlayer(gh.html)) {
            html = gh.html;
            guestBase = gh.base;
            asGuest = true;
            if (hg.log && hg.log.info) hg.log.info('账号今日额度已用 ' + (st.used || 0) + '/' + (st.limit || DEFAULT_LIMIT) + '，改走游客线路（不占额度）');
          } else {
            failQuota(st, !!(gh && (playbackRestriction(gh.html) || !hasPlayer(gh.html))));
          }
        }
        // 没有播放器标记不是删除证据；只在站点明确写明下架或 HTTP 404 时返回 NOT_FOUND。
        if (/<title\b[^>]*>\s*(?:deleted|video not found|video has been removed|视频不存在|视频已删除)\s*<\/title\s*>/i.test(html)) {
          fail('NOT_FOUND', '站点明确标记该视频不存在或已删除');
        }
        const playerMarkup = /<(?:div|video)\b[^>]*(?:\bid\s*=\s*["']?player_one\b|\bclass\s*=\s*["'][^"']*\bvideo-container\b)/i.test(html);
        // 只有账号会话成功打开带播放器的作品页时才计一次额度；游客线路和失败页都不计。
        if (!asGuest && accountOriginMem && playerMarkup) await quotaAdd(1);
        const urls = [];
        // 1) 真实地址：页面脚本在用户交互后 POST /vlk.php 取得（strencode 里的是带旧签名的兜底地址）
        // 签名 Referer 必须与真正取到播放器的那一站同源；非游客路径按当前 origin（含自动换站）现算
        const signPage = asGuest && guestBase ? guestBase + '/view_video.php?viewkey=' + vk : videoUrl(vk);
        const real = await vlkUrl(html, signPage, ctx, { guest: asGuest, base: asGuest ? guestBase : '' });
        if (real) urls.push(real);
        // 注释内的旧 source/脚本不是当前候选；包括未闭合注释（余下正文均属注释）。
        // 输入已由页面请求的 8 MiB maxBytes 约束；这里只做有界的单次剔除，不执行页面脚本。
        // <script> 内的 <!-- … //--> 是老式写法，浏览器照常执行，站点真实地址就在里面：只剔除脚本外的注释。
        const activeHtml = html.replace(/<!--[\s\S]*?(?:--!?>|$)|(<script\b[^>]*>)([\s\S]*?)(<\/script\s*>|$)/gi,
          function (_, open, body, close) { return open ? open + body.replace(/<!--|--!?>/g, '') + close : ''; });
        // 2) 兜底：现有 strencode2(escape) 地址提取；不处理注释中的旧调用。
        const fb = decodeStrencode(activeHtml);
        for (let i = 0; i < fb.length; i++) if (urls.indexOf(fb[i]) < 0) urls.push(fb[i]);
        // 3) 当前 HTML source；script/style/textarea/title 中的文本不是 source 节点。
        const sourceMarkup = activeHtml.replace(/<(script|style|textarea|title)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
        const srcRe = /<source\b[^>]*\bsrc=["']([^"']+\.(?:mp4|m3u8)[^"']*)["']/gi;
        let m;
        while ((m = srcRe.exec(sourceMarkup))) if (urls.indexOf(m[1]) < 0) urls.push(m[1]);
        if (!urls.length) {
          const host = new URL(videoUrl(vk)).hostname;
          // 页面正文摘要：下次再遇到「既不是游客门也不是额度页」的结构，能直接从日志看出站点写了什么，
          // 不用再靠截图猜。只取可见正文前 60 字，不含 Cookie/地址/账号。
          let excerpt = '';
          if (!playerMarkup) {
            excerpt = visibleText(html, 120);
            if (excerpt && hg.log && hg.log.info) hg.log.info('作品页无播放器｜账号页正文：' + visibleText(html, 300));
            if (hg.log && hg.log.info) hg.log.info('账号页结构：' + shapeOf(html));
            // 账号会话下的第三种门：再取一次游客页作对照，把两段正文都留在日志里，
            // 一次就能分清「账号被限」和「页面结构变了」，不用再让用户截图。
            if (accountOriginMem && !asGuest) {
              try {
                const ghost = await guestHtml(pageUrl, ctx);
                if (ghost) {
                  const gtext = visibleText(ghost.html, 300);
                  const ggate = playbackRestriction(ghost.html) || (quotaGate(ghost.html) ? '额度文案' : '');
                  if (hg.log && hg.log.info) hg.log.info('对照游客页（' + new URL(ghost.base).hostname + '）｜门禁：' + (ggate || '无') + '｜正文：' + gtext);
                  if (hg.log && hg.log.info) hg.log.info('游客页结构：' + shapeOf(ghost.html));
                }
              } catch (e) {}
            }
            if (excerpt && hg.log && hg.log.info) hg.log.info('提示：账号页未命中游客门/额度门，请看上面两段正文定位结构');
          }
          fail('UPSTREAM_CHANGED', '未取得播放地址（站点 ' + host + '；' +
            (accountOriginMem ? '已配置账号会话' : '游客模式') + '；' +
            (playerMarkup ? '有播放器标签但没有可用播放地址' : '页面未提供播放器标签或可用播放地址') + '）' +
            (excerpt ? '。页面正文开头：「' + excerpt + '」' : '') + '。尚无证据表明作品已删除');
        }
        const streams = await selectStreams(urls, params, ctx, asGuest);
        // 只缓存实际选中的兼容候选；未知元数据不伪装为已验证编码。
        await cacheUrl(vk, streams[0].url);
        return { streams: streams };
      },
    },
  };

  // 已确认不可播记录；不试播、不扫描，网络故障/取消/未知解析错误不拉黑。
  const HIDDEN_KEY = '91porn:hidden:v1';
  let hidden = null;
  async function hiddenState() {
    if (!hidden) {
      const saved = await readJson(HIDDEN_KEY, {});
      hidden = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    }
    const now = Date.now();
    Object.keys(hidden).forEach(function (k) { if (!hidden[k] || hidden[k].until <= now) delete hidden[k]; });
    return hidden;
  }
  async function hiddenId(id) {
    await accountOrigin();
    return (accountOriginMem || origin()) + '|' + (accountOriginMem ? 'account' : 'guest') + '|' + viewkeyOf(id);
  }
  async function markHidden(id, code) {
    const durations = { CONTENT_LOCKED: 3600000, INTERACTION_REQUIRED: 3600000,
      AUTH_REQUIRED: 3600000, NOT_FOUND: 86400000, UNSUPPORTED: 86400000 };
    if (!durations[code] || !viewkeyOf(id)) return;
    const state = await hiddenState(), key = await hiddenId(id);
    state[key] = { code: code, until: Date.now() + durations[code] };
    const keys = Object.keys(state).sort(function (a,b) { return state[b].until - state[a].until; });
    keys.slice(500).forEach(function (k) { delete state[k]; });
    await writeJson(HIDDEN_KEY, state);
  }
  async function filterItems(items) {
    const state = await hiddenState();
    const out = [];
    for (let i=0; i<items.length; i++) {
      if (!state[await hiddenId(items[i].id)]) out.push(items[i]);
    }
    return out;
  }
  // 原始 next 保持不变：某页被过滤为空也不能把后续分页截断。
  for (const entry of [[api.catalog, 'list'], [api.search, 'search']]) {
    const original = entry[0][entry[1]];
    entry[0][entry[1]] = async function (params, ctx) {
      const result = await original(params, ctx);
      return Object.assign({}, result, { items: await filterItems(result.items) });
    };
  }
  const originalHome = api.home.getSections;
  api.home.getSections = async function (params, ctx) {
    const result = await originalHome(params, ctx), sections = [];
    for (const section of result.items) {
      const items = await filterItems(section.items);
      if (items.length) sections.push(Object.assign({}, section, { items: items }));
    }
    return Object.assign({}, result, { items: sections });
  };
  const originalResolve = api.media.resolvePlayback;
  api.media.resolvePlayback = async function (params, ctx) {
    const id = params && (params.episodeId || params.mediaId);
    try {
      const result = await originalResolve(params, ctx);
      const state = await hiddenState(), key = await hiddenId(id);
      if (state[key]) { delete state[key]; await writeJson(HIDDEN_KEY, state); }
      return result;
    } catch (e) {
      await markHidden(id, e && e.code);
      throw e;
    }
  };
  // 登录/退出成功即清除权限旧记录；失败或取消不能抹掉旧状态。
  for (const method of ['submit', 'logout']) {
    const original = api.auth[method];
    api.auth[method] = async function (params, ctx) {
      const result = await original(params, ctx);
      hidden = {};
      await writeJson(HIDDEN_KEY, hidden);
      return result;
    };
  }
  return api;
}
