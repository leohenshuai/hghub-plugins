// 详情 → 宿主 locked 门控 → 播放解析；仅夹具，不连接真实账号。
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const source = await fs.readFile(new URL('../../plugins/91porn.js', import.meta.url), 'utf8');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
class PluginError extends Error {
  constructor(code, message, extra) { super(message); this.code = code; this.extra = extra; }
}
const BASE = 'https://sp2026.com';
const VERIFY = '<title>91porn</title><div class="notice">你需要邮箱验证才能进行下一步操作。</div>';
const QUOTA = '<title>91porn</title><div class="notice">注册未满7天的账号每天最多观看10个最新视频，您今天已达上限。7天前的视频不受限制。</div>';
const LOGIN = '<b>最新视频仅限登录用户观看，请<a href="login.php">登录</a>或<a href="signup.php">免费注册</a>后观看。游客可以观看 7 天前的视频。</b>';
const PLAYABLE = '<title>旧片</title><div id="player_one"><video><source src="https://cdn.fixture.invalid/old.mp4"></video></div>';
function setup(accountPage, guestPage, loggedIn = true) {
  const store = new Map(loggedIn ? [['91porn:accountOrigin:v1', BASE]] : []);
  const calls = [];
  const api = factory({
    PluginError, endpoint: { current: { url: BASE } },
    storage: { get: async k => store.get(k), set: async (k, v) => store.set(k, v) },
    log: { info() {} },
    html: { parse: () => ({ first: () => null, select: () => [] }) },
    http: { fetch: async request => {
      calls.push(request);
      if (request.responseType === 'bytes') return { ok: true, status: 206, data: new Uint8Array(32) };
      return { ok: true, status: 200, data: request.credentials === 'include' ? accountPage : guestPage };
    } },
  });
  return { api, store, calls };
}
async function detailThenPlay(h, id) {
  const detail = await h.api.media.getDetail({ id }, {});
  const list = detail.playlists[0], episode = list.episodes[0];
  // 与 PluginMediaDetail 的播放前置检查相同；不能直接调 resolve 掩盖 locked 缺陷。
  assert.ok(!episode.locked, 'host must be able to reach resolvePlayback for recoverable account gates');
  assert.equal(episode.lockReason, undefined, 'do not expose a stale locked reason');
  assert.equal(h.calls.length, 1, 'detail must not probe guest pages, signing or media');
  return h.api.media.resolvePlayback({ mediaId: detail.id, playlistId: list.id, episodeId: episode.id }, {});
}
let passed = 0;
for (const [kind, accountPage, errorCode] of [['email', VERIFY, 'INTERACTION_REQUIRED'], ['quota', QUOTA, 'CONTENT_LOCKED']]) {
  for (const withLoginText of [false, true]) {
    const h = setup(accountPage + (withLoginText ? LOGIN : ''), PLAYABLE);
    const result = await detailThenPlay(h, kind + (withLoginText ? 'mixed' : 'old'));
    assert.equal(result.streams[0].url, 'https://cdn.fixture.invalid/old.mp4');
    assert.match(result.streams[0].label, /游客/);
    assert.equal(h.store.get('91porn:quota:v1'), undefined, 'guest route does not count account quota');
    const accountRequests = h.calls.filter(r => r.credentials === 'include');
    assert.ok(accountRequests.every(r => new URL(r.url).origin === BASE));
    assert.ok(accountRequests.every(r => !('Cookie' in r.headers)), 'do not override host account cookies');
    assert.ok(h.calls.filter(r => r.credentials === 'omit').every(r => r.headers.Cookie === 'language=cn_CN'));
    passed++;
  }
  const blocked = setup(accountPage, LOGIN);
  await assert.rejects(detailThenPlay(blocked, kind + 'blocked'), e => e.code === errorCode);
  assert.ok(blocked.calls.every(r => r.responseType !== 'bytes' && !r.url.endsWith('/vlk.php')), 'blocked pages cannot request media or signing');
  passed++;
  const unknown = setup(accountPage, '<title>91porn</title><div>暂不可用</div>');
  await assert.rejects(detailThenPlay(unknown, kind + 'unknown'), e => e.code === errorCode);
  passed++;
}
for (const loggedIn of [false, true]) {
  const h = setup(LOGIN, LOGIN, loggedIn);
  const detail = await h.api.media.getDetail({ id: 'newlocked' }, {});
  assert.equal(detail.playlists[0].episodes[0].locked, true, 'explicit login restriction without recoverable account gate stays locked');
  assert.match(detail.playlists[0].episodes[0].lockReason, loggedIn ? /重新登录/ : /游客/);
  assert.equal(h.calls.length, 1);
  passed++;
}
const normal = setup(PLAYABLE, PLAYABLE);
const stream = await detailThenPlay(normal, 'normal');
assert.equal(stream.streams[0].url, 'https://cdn.fixture.invalid/old.mp4');
assert.match(stream.streams[0].label, /^线路/);
passed++;
console.log(`${passed} detail-to-playback cases passed (mocked; no real account or iOS validation)`);
