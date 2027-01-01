import fs from 'node:fs'; import assert from 'node:assert/strict'; import { createHash } from 'node:crypto';
const { default: factory } = await import('data:text/javascript;base64,' + fs.readFileSync('plugins/haijiao.js').toString('base64'));
class PluginError extends Error { constructor(c, m) { super(m); this.code = c; } }
const b64 = (s) => Buffer.from(s).toString('base64'), enc = (v) => b64(b64(b64(JSON.stringify(v))));
const ok = (v) => JSON.stringify({ isEncrypted: true, errorCode: 0, success: true, data: enc(v) });
const anon = JSON.stringify({ isEncrypted: false, errorCode: 1, success: false, message: '请先登录' });
function host(o = {}) {
  const store = new Map(), calls = [];
  const api = factory({ PluginError, endpoint: {}, log: {}, settings: { get() {} },
    codec: { base64Decode: (s) => new Uint8Array(Buffer.from(s, 'base64')), utf8Decode: (b) => Buffer.from(b).toString(), base64Encode: (b) => Buffer.from(b).toString('base64') },
    crypto: { digest: (a, d) => new Uint8Array(createHash(a).update(d).digest()) },
    storage: { get: async (k) => store.get(k), set: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); } },
    http: { fetch: async (r) => { calls.push(r); const p = new URL(r.url).pathname;
      const data = p.endsWith('/isNeed') ? ok(!!o.captcha) : p.endsWith('/signin') ? (o.bad ? JSON.stringify({ errorCode: 2, success: false, message: '密码错误' }) : ok({ token: 'TK', user: { id: 7, nickname: '测试' } })) : (o.expired ? anon : ok({ id: 7 }));
      return { ok: true, status: 200, data }; } } });
  return { api, store, calls };
}
const code = async (p) => { try { await p; } catch (e) { return e.code; } return 'OK'; };
const go = (h, values = { username: 'u', password: 'p-secret' }) => h.api.auth.submit({ methodId: 'password', values }, {});
let h = host(); assert.equal(await h.api.auth.getProfile({}, {}), null);
assert.equal(await code(h.api.media.resolvePlayback({ episodeId: 'E:1:2:topic' }, {})), 'AUTH_REQUIRED');
assert.equal((await go(h)).user.name, '测试'); assert(!JSON.stringify([...h.store]).includes('p-secret'), '不保存密码');
await h.api.auth.getProfile({}, {}); assert.equal(h.calls.at(-1).headers['X-User-Token'], 'TK'); assert.equal(h.calls.at(-1).headers['X-User-Id'], '7');
await h.api.auth.logout(); assert.equal(h.store.size, 0);
assert.equal(await code(go(host(), {})), 'AUTH_INVALID'); assert.equal(await code(go(host({ bad: 1 }))), 'AUTH_INVALID');
h = host({ captcha: 1 }); assert.equal(await code(go(h)), 'INTERACTION_REQUIRED'); assert.equal(h.calls.length, 1, '需验证时不提交密码');
h = host({ expired: 1 }); await go(h); assert.equal(await code(h.api.auth.getProfile({}, {})), 'AUTH_EXPIRED'); assert.equal(h.store.size, 0);
console.log('PASS haijiao login');
