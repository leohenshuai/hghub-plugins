// Offline, technical fixtures only. Execute the unmodified public plugin exports.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { parseHTML } from '../kkav-repair20/html-shim.mjs';
const file = process.argv[2] || new URL('../../plugins/mwxk62.js', import.meta.url);
const source = await fs.readFile(file, 'utf8');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
class PluginError extends Error {
  constructor(code, message, options = {}) { super(message); this.code = code; this.details = options.details; }
}
const ENTRY = 'https://62mwxk.com', CURRENT = 'https://www.86dufz.com';
const entry = "<script>eval(decodeURIComponent('url2%2Epush%28%2286dufz%2Ecom%22%29%3B'))</script>";
// Exact technical response observed 2026-12-16; contains no content metadata.
const redirect = '<meta http-equiv="refresh" content="0;url=/index.htm">';
function host(probe) {
  const calls = [], writes = [];
  const hg = { PluginError, html: { parse: parseHTML }, storage: { get: async () => undefined, set: async (...args) => writes.push(args) },
    http: { fetch: async req => {
      calls.push(req);
      assert.equal(new URL(req.url).protocol, 'https:');
      assert.ok(req.timeoutMs > 0 && req.timeoutMs <= 20000);
      if (req.url === ENTRY + '/home.htm') return { ok: true, status: 200, data: entry };
      return probe(req);
    } } };
  return { api: factory(hg), calls, writes, ctx: { signal: new AbortController().signal } };
}
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, data });
let passed = 0;
async function test(name, run) { await run(); passed++; console.log('PASS', name); }
async function rejected(probe, expected) {
  const h = host(probe);
  let caught;
  await assert.rejects(h.api.home.getSections({}, h.ctx), e => { caught = e; return e.code === expected; });
  assert.equal(h.writes.length, 0, 'never cache a malformed or inaccessible site');
  return { ...h, error: caught };
}
await test('live-shaped HTTP200 HTML is upstream structure change, not all domains down', async () => {
  const h = await rejected(() => response(redirect), 'UPSTREAM_CHANGED');
  assert.match(h.error.message, /域名可达/);
  assert.equal(h.error.details.stage, 'static-site-discovery');
  assert.equal(h.error.details.origin, CURRENT);
  assert.deepEqual(h.error.details.probes[0], {stage:'tags', origin:CURRENT, status:200, shape:'invalid-json'});
  assert.equal(h.calls.length, 4, 'entry plus two unique API origins and one bounded static homepage');
  assert.equal(h.calls[3].url, CURRENT + '/home.htm');
  assert.ok(!JSON.stringify(h.error.details).includes(redirect));
});
for (const data of ['{"code":0,"data":{}}', '{"enc":3,"n":"fixture","d":"bad"}'])
  await test('invalid successful response is UPSTREAM_CHANGED', () => rejected(() => response(data), 'UPSTREAM_CHANGED'));
await test('API business error stays UPSTREAM_ERROR without exposing its message', async () => {
  const h = await rejected(() => response('{"code":9,"msg":"private fixture message"}'), 'UPSTREAM_ERROR');
  assert.ok(!JSON.stringify(h.error).includes('private fixture message'));
});
await test('HTTP503 stays UPSTREAM_ERROR', () => rejected(() => response('', 503), 'UPSTREAM_ERROR'));
for (const code of ['NETWORK','TIMEOUT'])
  await test('pure '+code+' failure preserves network meaning', () => rejected(() => { throw new PluginError(code, 'injected'); }, code));
await test('reachable changed current API is not hidden by unreachable fallback', () => rejected(req => {
  if (req.url.startsWith(CURRENT)) return response(redirect);
  throw new PluginError('NETWORK', 'injected');
}, 'UPSTREAM_CHANGED'));
for (const code of ['CANCELLED','AUTH_REQUIRED','RATE_LIMITED','INTERACTION_REQUIRED'])
  await test('discovery never bypasses '+code, async () => {
    const h = await rejected(() => { throw new PluginError(code, 'injected'); }, code);
    assert.equal(h.calls.length, 2, 'no alternate origin after terminal condition');
  });
await test('invalid current site still permits verified official fallback recovery', async () => {
  const h = host(req => req.url.startsWith(CURRENT) ? response(redirect) : response('{"code":0,"data":[]}'));
  const result = await h.api.catalog.getCategories({}, h.ctx);
  assert.ok(Array.isArray(result) && result.length > 0);
  assert.equal(h.writes[0][0], 'site:v2');
  assert.equal(h.writes[0][1].url, 'https://www.53fuwk.com');
});
console.log(passed + ' KKAV discovery diagnostics cases passed (offline Node; not QuickJS/iOS)');
