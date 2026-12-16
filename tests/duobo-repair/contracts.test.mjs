import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync(new URL('../../plugins/duobo.js', import.meta.url), 'utf8');
const { default: createPlugin, meta } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
class PluginError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const key = '2026/11/19/technical sample+百分号%#&.mp4';
function freshHost() {
  const parts = [
    { ts: Date.now(), stat: { files: 1, posts: 1, matchedPosts: 1, unmatched: 0 } },
    [[42, '2026-11-19', '技术夹具', 0, [], '']],
    [],
    { 42: [[key, 1024, 1]] },
  ].map(JSON.stringify);
  const calls = [];
  return {
    PluginError, calls,
    storage: { get: async k => k === 'idx:n' ? 4 : k === 'idx:sizes' ? [1, 1, 1, 1] : parts[Number(k.split(':')[1])] },
    http: { fetch: async req => { calls.push(req); throw new Error('Unexpected HTTP in fresh-cache fixture'); } },
  };
}

test('media defaults keep HTTPS and the required Referer, without disabling TLS', () => {
  assert.equal(meta.version, '1.0.3');
  assert.notEqual(meta.allowInsecureHttp, true);
  assert.equal(meta.defaultHeaders.Referer, 'https://duobo.vip/');
  assert.equal(Object.keys(meta.defaultHeaders).some(k => /^(host|range|cookie|authorization)$/i.test(k)), false);
});
for (const reason of ['play', 'preload', 'refresh']) {
  test(`${reason}: exact object key encoded once, HTTPS progressive, effective media headers intact`, async () => {
    const hg = freshHost();
    const out = await createPlugin(hg).media.resolvePlayback({ mediaId: '42', episodeId: '0', playlistId: 'main', reason, codecs: ['h264'] }, {});
    assert.equal(out.streams.length, 1);
    const stream = out.streams[0];
    assert.equal(stream.url, 'https://sgp1.vultrobjects.com/pan.duobo.vip/uploads/' + key.split('/').map(encodeURIComponent).join('/'));
    assert.equal(decodeURIComponent(new URL(stream.url).pathname.slice('/pan.duobo.vip/uploads/'.length)), key);
    assert.equal(new URL(stream.url).search, '');
    assert.equal(new URL(stream.url).hash, '');
    assert.equal(stream.format, 'progressive');
    assert.equal(stream.kind, 'media');
    assert.equal(stream.headers.Referer, meta.defaultHeaders.Referer);
    assert.equal(stream.headers['User-Agent'], meta.defaultHeaders['User-Agent']);
    assert.equal(hg.calls.length, 0, 'resolution does not add a blocking media preflight');
  });
}
test('fresh-cache detail preserves the stable episode used by resolution, with no media GET', async () => {
  const hg = freshHost();
  const d = await createPlugin(hg).media.getDetail({ id: '42' }, {});
  assert.equal(d.id, '42');
  assert.equal(d.playlists[0].id, 'main');
  assert.equal(d.playlists[0].episodes[0].id, '0');
  assert.equal(hg.calls.length, 0);
});
test('missing file remains a whitelisted NOT_FOUND error', async () => {
  const hg = freshHost();
  await assert.rejects(createPlugin(hg).media.resolvePlayback({ mediaId: '42', episodeId: '2' }, {}), e => e.code === 'NOT_FOUND');
});
test('explicit rebuild: bucket HTTP 503 HTML is UPSTREAM_ERROR, not an address rewrite or parser-change claim', async () => {
  const requests = [];
  const signal = new AbortController().signal;
  const hg = {
    PluginError,
    storage: { get: async () => undefined },
    http: { fetch: async req => {
      requests.push(req);
      if (new URL(req.url).hostname === 'sgp1.vultrobjects.com') {
        assert.equal(req.headers.Referer, 'https://duobo.vip/');
        assert.equal(req.responseType, 'text');
        assert.equal(req.signal, signal);
        return { ok: false, status: 503, data: '<html>Service Unavailable</html>', headers: { 'content-type': 'text/html' } };
      }
      return { ok: true, status: 200, data: [], headers: { 'x-wp-totalpages': '1' } };
    } },
  };
  await assert.rejects(createPlugin(hg).ui.submit({ actionId: 'rebuild', values: {} }, { signal }), e => e.code === 'UPSTREAM_ERROR');
  assert.ok(requests.some(r => new URL(r.url).hostname === 'sgp1.vultrobjects.com'));
});
