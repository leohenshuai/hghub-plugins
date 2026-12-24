// repair24 夹具回归公共宿主：零依赖，node 与 qjs 通用；不联网。
// 用法：node|qjs tests/<id>-repair24/run.mjs [插件路径]
const isNode = typeof process !== 'undefined' && !!process.versions;

// 仅覆盖插件用到的绝对/根相对地址；宿主自带 URL 时不使用
if (typeof globalThis.URL === 'undefined') {
  globalThis.URL = class {
    constructor(u, base) {
      let s = String(u);
      if (!/^https?:\/\//i.test(s)) s = String(base).match(/^https?:\/\/[^/]+/)[0] + (s[0] === '/' ? '' : '/') + s;
      const m = s.match(/^(https?:)\/\/([^/?#]+)([^?#]*)/i);
      this.href = s; this.protocol = m[1]; this.host = this.hostname = m[2]; this.pathname = m[3] || '/'; this.origin = m[1] + '//' + m[2];
    }
  };
}

// 极简 DOM：支持 标签/#id/.class/[a]/[a=|^=|*=]、后代、> 与逗号
function parse(html) {
  const root = { tag: '#document', attrs: {}, kids: [], parent: null };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>|<\/([\w-]+)\s*>|<([\w-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  const attrs = (s) => { const o = {}; s.replace(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g, (_, k, a, b, c) => { o[k] = a ?? b ?? c ?? ''; }); return o; };
  const add = (tag, a) => { const n = { tag, attrs: a, kids: [], parent: cur }; cur.kids.push(n); return n; };
  let m;
  while ((m = re.exec(html))) {
    if (m[1]) add(m[1], attrs(m[2])).kids.push(m[3]);
    else if (m[4]) { let p = cur; while (p !== root && p.tag !== m[4]) p = p.parent; if (p !== root) cur = p.parent; }
    else if (m[5]) { const n = add(m[5], attrs(m[6])); if (!/^(img|meta|link|br|input|source)$/.test(m[5]) && !/\/$/.test(m[6])) cur = n; }
    else if (m[7]) cur.kids.push(m[7]);
  }
  return wrap(root);
}
function simple(n, s) {
  const tag = s.match(/^[\w-]+/);
  if (tag && n.tag !== tag[0]) return false;
  const re = /#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([*^]?=)"([^"]*)")?\]|:not\(\[([\w-]+)\]\)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1] && n.attrs.id !== m[1]) return false;
    if (m[2] && !String(n.attrs.class || '').split(/\s+/).includes(m[2])) return false;
    if (m[3]) {
      const v = n.attrs[m[3]];
      if (v === undefined) return false;
      if (m[4] === '=' && v !== m[5]) return false;
      if (m[4] === '^=' && !v.startsWith(m[5])) return false;
      if (m[4] === '*=' && !v.includes(m[5])) return false;
    }
    if (m[6] && n.attrs[m[6]] !== undefined) return false;
  }
  return true;
}
function matches(n, parts) {
  if (!simple(n, parts[parts.length - 1])) return false;
  let rest = parts.slice(0, -1);
  if (!rest.length) return true;
  const child = rest[rest.length - 1] === '>';
  if (child) rest = rest.slice(0, -1);
  for (let p = n.parent; p; p = child ? null : p.parent) if (matches(p, rest)) return true;
  return false;
}
function wrap(n) {
  const text = (x) => typeof x === 'string' ? x : x.kids.map(text).join('');
  const api = {
    tag: n.tag,
    select(sel) {
      const groups = sel.split(',').map((g) => g.trim().split(/\s+/)), out = [];
      (function walk(x) { for (const k of x.kids) if (typeof k !== 'string') { if (groups.some((g) => matches(k, g))) out.push(wrap(k)); walk(k); } })(n);
      return out;
    },
    first: (s) => api.select(s)[0] || null,
    text: () => text(n).replace(/\s+/g, ' ').trim(),
    attr: (k) => n.attrs[k] ?? null,
  };
  return api;
}

class PluginError extends Error { constructor(code, message) { super(message); this.code = code; } }

export function check(v, label) { if (!v) throw new Error('断言失败：' + label); check.count++; }
check.count = 0;

// respond(req) 返回 { status, data } 或字符串
export async function run(id, body) {
  let source;
  const path = (isNode ? process.argv[2] : scriptArgs[1]) || 'plugins/' + id + '.js';
  if (isNode) source = (await import('node:fs')).readFileSync(path, 'utf8');
  else source = (await import('std')).loadFile(path);
  const factory = new Function(source.replace('export const meta', 'const meta').replace('export default function', 'return function'))();
  const load = (respond) => {
    const requests = [], store = {};
    const api = factory({
      PluginError, html: { parse },
      http: { async fetch(req) {
        requests.push(req);
        let r = respond(req);
        if (typeof r === 'string') r = { status: 200, data: r };
        return { ok: r.status >= 200 && r.status < 300, status: r.status, data: r.data, url: req.url, headers: {} };
      } },
      storage: { async get(k) { return store[k]; }, async set(k, v) { store[k] = v; }, async delete(k) { delete store[k]; } },
      settings: { get: () => undefined }, endpoint: { current: null }, env: { features: [] }, log: { info() {}, warn() {} },
    });
    return { api, requests };
  };
  try {
    await body(load);
    console.log('PASS ' + id + ' (' + check.count + ' 项)');
  } catch (e) {
    console.log('FAIL ' + id + ' ' + (e.code ? e.code + ' ' : '') + e.message);
    if (isNode) process.exitCode = 1; else (await import('std')).exit(1);
  }
}
