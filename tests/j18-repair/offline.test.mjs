import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { makeHost } from '../../../hghub-audit/host.mjs';

const source = await fs.readFile(new URL('../../plugins/j18.js', import.meta.url), 'utf8');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
const fixture = await fs.readFile(new URL('./site-shape-2026-11.html', import.meta.url), 'utf8');
class PluginError extends Error { constructor(code, message) { super(message); this.code = code; } }
function setup(fetch) {
  const base = makeHost(), calls = [];
  base.PluginError = PluginError;
  base.http.fetch = async req => { calls.push(req); return fetch(req, calls); };
  return { api: factory(base), calls };
}
let count = 0;
async function test(name, fn) { await fn(); console.log('PASS', name); count++; }
const ok = req => ({ ok: true, status: 200, url: req.url, data: fixture });

await test('actual export parses observed movie, drama, next-page and category shapes', async () => {
  const h = setup(ok);
  const home = await h.api.home.getSections({}, { signal: { aborted: false } });
  assert.equal(home.items.length, 3);
  assert.deepEqual(home.items[0].items.map(x => x.id), ['123', '456']);
  assert.equal(home.items[0].items[0].cover, 'https://18j.tv/upload/a.jpg');
  const list = await h.api.catalog.list({ categoryId: 'p:/label/new/' }, { signal: { aborted: false } });
  assert.equal(list.next, '/label/new/page/2/');
  const cats = await h.api.catalog.getCategories({}, { signal: { aborted: false } });
  assert.deepEqual(cats[1].children.map(x => x.id), ['t:1', 't:11']);
});

await test('home has one 9s total deadline, no retries, and preserves TIMEOUT', async () => {
  const original = Date.now; let clock = 100000;
  Date.now = () => clock;
  try {
    const h = setup(req => { assert.equal(req.retry, 0); assert.ok(req.timeoutMs > 0 && req.timeoutMs <= 3500); clock += req.timeoutMs; throw new PluginError('TIMEOUT', 'injected'); });
    await assert.rejects(h.api.home.getSections({}, { signal: { aborted: false } }), e => e.code === 'TIMEOUT');
    assert.equal(clock, 109000);
    assert.equal(h.calls.length, 3);
    assert.deepEqual(h.calls.map(x => x.timeoutMs), [3500, 3500, 2000]);
  } finally { Date.now = original; }
});

await test('host ctx deadline shortens home below its own deadline', async () => {
  const original = Date.now; let clock = 200000;
  Date.now = () => clock;
  try {
    const h = setup(req => { clock += req.timeoutMs; throw new PluginError('TIMEOUT', 'injected'); });
    await assert.rejects(h.api.home.getSections({}, { signal: { aborted: false }, deadline: 205000 }), e => e.code === 'TIMEOUT');
    assert.equal(clock, 205000);
    assert.equal(h.calls.length, 2);
  } finally { Date.now = original; }
});

await test('category refresh falls back after one bounded 4s attempt', async () => {
  const original = Date.now; let clock = 300000;
  Date.now = () => clock;
  try {
    const h = setup(req => { assert.equal(req.retry, 0); clock += req.timeoutMs; throw new PluginError('TIMEOUT', 'injected'); });
    const cats = await h.api.catalog.getCategories({}, { signal: { aborted: false } });
    assert.equal(clock, 304000);
    assert.equal(h.calls.length, 1);
    assert.equal(cats[0].id, 'hot');
    assert.ok(cats.some(x => x.id === 'g:1'));
  } finally { Date.now = original; }
});

for (const code of ['CANCELLED', 'AUTH_REQUIRED', 'AUTH_INVALID', 'AUTH_EXPIRED', 'CONTENT_LOCKED', 'RATE_LIMITED', 'INTERACTION_REQUIRED']) {
  await test('home/category preserve ' + code, async () => {
    const h1 = setup(() => { throw new PluginError(code, 'terminal'); });
    await assert.rejects(h1.api.home.getSections({}, { signal: { aborted: false } }), e => e.code === code);
    assert.equal(h1.calls.length, 1);
    const h2 = setup(() => { throw new PluginError(code, 'terminal'); });
    await assert.rejects(h2.api.catalog.getCategories({}, { signal: { aborted: false } }), e => e.code === code);
    assert.equal(h2.calls.length, 1);
  });
}

await test('abort wins over transport NETWORK', async () => {
  const signal = { aborted: false };
  const h = setup(() => { signal.aborted = true; throw new PluginError('NETWORK', 'transport'); });
  await assert.rejects(h.api.home.getSections({}, { signal }), e => e.code === 'CANCELLED');
  assert.equal(h.calls.length, 1);
});

await test('HTTP auth and rate-limit meanings are not flattened', async () => {
  for (const [status, code] of [[401, 'AUTH_REQUIRED'], [429, 'RATE_LIMITED']]) {
    const h = setup(req => ({ ok: false, status, url: req.url, data: '' }));
    await assert.rejects(h.api.home.getSections({}, { signal: { aborted: false } }), e => e.code === code);
    assert.equal(h.calls.length, 1);
  }
});
await test('home returns real partial sections on a later transport failure', async () => {
  const h = setup(req => {
    if (req.url.endsWith('/label/new/')) return ok(req);
    throw new PluginError('NETWORK', 'injected');
  });
  const r = await h.api.home.getSections({}, { signal: { aborted: false } });
  assert.deepEqual(r.items.map(x => x.id), ['new']);
});

await test('home network error is explicit and does not print underlying URLs', async () => {
  const h = setup(() => { throw new PluginError('NETWORK', 'injected'); });
  await assert.rejects(h.api.home.getSections({}, {}), e => e.code === 'NETWORK' && /18J\.TV 首页栏目连接失败/.test(e.message));
});

await test('cached categories still honor a cancelled call', async () => {
  const h = setup(ok);
  await h.api.catalog.getCategories({}, {});
  await assert.rejects(h.api.catalog.getCategories({}, { signal: { aborted: true } }), e => e.code === 'CANCELLED');
  assert.equal(h.calls.length, 1);
});

await test('search does not suppress terminal failure from the secondary channel', async () => {
  const terminal = new PluginError('AUTH_REQUIRED', 'injected');
  const h = setup(req => {
    if (req.url.includes('/ch/movie/')) return ok(req);
    throw terminal;
  });
  await assert.rejects(h.api.search.search({ query: 'test' }, {}), e => e === terminal);
});

console.log(count + ' J18 actual-export offline cases passed');
