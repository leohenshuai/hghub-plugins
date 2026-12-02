// 主站 91porn.com 的 Cloudflare 人机验证：cf_clearance 与 UA 绑定，插件按候选 UA 重试并记住命中项
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const source = await fs.readFile(new URL('../../plugins/91porn.js', import.meta.url), 'utf8');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
class PluginError extends Error { constructor(code, message, extra) { super(message); this.code = code; this.extra = extra; } }

const CHALLENGE = '<html><title>Just a moment...</title><div id="challenge-form">checking</div></html>';
const PLAYABLE = '<title>ok</title><div id="player_one"><video><source src="https://cdn.fixture.invalid/main.mp4"></video></div>';

function harness(winUa, opts) {
  const calls = [];
  const map = new Map(Object.entries((opts && opts.storage) || {}));
  const hg = {
    PluginError,
    endpoint: { current: { url: 'https://91porn.com' } },
    storage: { get: async k => (map.has(k) ? map.get(k) : null), set: async (k, v) => { map.set(k, v); } },
    log: { info: () => {} },
    html: { parse: () => ({ first: () => null, select: () => [] }) },
    http: {
      fetch: async r => {
        calls.push(r);
        if (r.responseType === 'bytes') return { ok: true, status: 206, data: new Uint8Array(32) };
        const ua = (r.headers && r.headers['User-Agent']) || '';
        if (ua.indexOf(winUa) >= 0) return { ok: true, status: 200, data: PLAYABLE };
        return { ok: false, status: 403, data: CHALLENGE };
      },
    },
  };
  return { api: factory(hg), calls, map };
}

let n = 0;

// 1) 默认 UA 被验证页挡回 → 换 Safari UA 命中 → 记住命中 UA
{
  const win = 'iPhone OS 18_0';
  const { api, calls, map } = harness(win);
  const p = await api.media.resolvePlayback({ episodeId: 'vkmain' }, {});
  assert.equal(p.streams[0].url, 'https://cdn.fixture.invalid/main.mp4');
  const saved = map.get('91porn:ua:v1');
  assert.ok(saved && saved.ua.indexOf(win) >= 0, 'working UA must be persisted');
  assert.ok(calls.length >= 2, 'must retry with another UA');
  n++;
}

// 2) 已记住的 UA 直接复用，不再逐个试
{
  const win = 'iPhone OS 26_1';
  const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
  const { api, calls } = harness(win, { storage: { '91porn:ua:v1': { origin: 'https://91porn.com', ua: ua } } });
  const p = await api.media.resolvePlayback({ episodeId: 'vkmain2' }, {});
  assert.equal(p.streams[0].url, 'https://cdn.fixture.invalid/main.mp4');
  const pageCalls = calls.filter(c => /view_video\.php/.test(c.url));
  assert.equal(pageCalls.length, 1, 'cached UA should succeed on the first request');
  assert.equal(pageCalls[0].headers['User-Agent'], ua);
  n++;
}

// 3) 普通 403（不是验证页）不得触发 UA 轮换
{
  const calls = [];
  const hg = {
    PluginError,
    endpoint: { current: { url: 'https://91porn.com' } },
    storage: { get: async () => null, set: async () => {} },
    log: { info: () => {} },
    html: { parse: () => ({ first: () => null, select: () => [] }) },
    http: { fetch: async r => { calls.push(r); return { ok: false, status: 403, data: '<html><title>403</title>Forbidden</html>' }; } },
  };
  await assert.rejects(factory(hg).media.resolvePlayback({ episodeId: 'vkx' }, {}), e => e.code === 'UPSTREAM_ERROR');
  assert.ok(calls.length <= 3, 'plain 403 must not fan out over UA candidates');
  n++;
}

console.log(n + ' challenge cases passed (mocked; real Cloudflare clearance not re-verified here)');
