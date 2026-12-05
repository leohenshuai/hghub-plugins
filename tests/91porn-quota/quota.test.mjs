// 91porn 账号每日额度（注册未满 7 天每天 10 个最新视频）识别与降级回归
// 夹具来自 2026-12-01 站点真实页面文案；不联网，不发真实凭据。
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

function asObj(v) { return typeof v === 'string' ? JSON.parse(v) : v; }
function localDay() { const d = new Date(); const p = n => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }

const source = await fs.readFile(new URL('../../plugins/91porn.js', import.meta.url), 'utf8');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
class PluginError extends Error { constructor(code, message, extra) { super(message); this.code = code; this.extra = extra; } }

const MULTI = [
  '<b>注册未满7天的账号每天最多观看10个最新视频，您今天已达上限。7天前的视频不受限制。</b>',
  '<b>注册时间未满 7 天，每日最多观看 10 个最新视频，今日已达上限</b>',
  '<b>You registered less than 7 days ago; up to 10 new videos per day. Daily limit reached.</b>',
  '<b>註冊未滿7天，每日最多觀看10個最新影片，今日已達上限</b>',
];
const GUEST_GATE = '<b>最新视频仅限登录用户观看，请<a href=login.php>登录</a>或<a href=signup.php>免费注册</a>后观看。游客可以观看 7 天前的视频。</b>';
const PLAYABLE = '<title>旧片</title><div id="player_one"><video><source src="https://cdn.fixture.invalid/old.mp4?st=x"></div>';

function memStorage(init) {
  const map = new Map(Object.entries(init || {}));
  return {
    get: async k => (map.has(k) ? map.get(k) : null),
    set: async (k, v) => { map.set(k, v); },
    _map: map,
  };
}

function harness(opts) {
  const calls = [];
  const storage = memStorage(opts.storage || {});
  const hg = {
    PluginError,
    endpoint: { current: { url: 'https://sp2026.com' } },
    storage,
    log: { info: () => {}, warn: () => {}, error: () => {} },
    html: { parse: () => ({ first: () => null, select: () => [] }) },
    http: {
      fetch: async r => {
        calls.push(r);
        if (r.responseType === 'bytes') return { ok: true, status: 206, data: new Uint8Array(32) };
        const isAccount = r.credentials === 'include';
        let html;
        if (isAccount) html = opts.accountPage === 'quota' ? '<div id="player_one">' + MULTI[0] + '</div>' : opts.accountPage;
        else html = opts.guestPage || '';
        return { ok: true, status: 200, data: html };
      },
    },
  };
  return { api: factory(hg), calls, storage };
}

let n = 0;

// 1) 中文/繁中/英文额度文案交给播放解析处理，不能提前锁死游客降级入口
for (const text of MULTI) {
  const { api } = harness({ storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' }, accountPage: '<div id="player_one">' + text + '</div>', guestPage: '' });
  const d = await api.media.getDetail({ id: 'abc123' }, {});
  assert.ok(!d.playlists[0].episodes[0].locked, 'quota gate must reach playback resolution');
  assert.equal(d.playlists[0].episodes[0].lockReason, undefined);
  n++;
}

// 2) 额度页 + 游客页可播（发布满 7 天）→ 自动走游客线路，不报错、不计额度
{
  const { api, calls, storage } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<div id="player_one">' + MULTI[0] + '</div>',
    guestPage: PLAYABLE,
  });
  const p = await api.media.resolvePlayback({ episodeId: 'vkold1' }, {});
  assert.equal(p.streams[0].url, 'https://cdn.fixture.invalid/old.mp4?st=x');
  assert.match(p.streams[0].label, /游客/);
  assert.equal(calls.filter(c => c.credentials === 'omit' && /view_video\.php/.test(c.url)).length, 1, 'one guest page fetch');
  const used = await storage.get('91porn:quota:v1');
  assert.equal(used, null, 'guest fallback must not consume quota');
  n++;
}

// 3) 额度页 + 游客也被 7 天限制挡住 → CONTENT_LOCKED，带配额与 0 点重试提示，不提示重登
{
  const { api } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com', '91porn:quota:v1': JSON.stringify({ day: localDay(), used: 9, limit: 10 }) },
    accountPage: '<div id="player_one">' + MULTI[0] + '</div>',
    guestPage: '<div class="video-container">' + GUEST_GATE + '</div>',
  });
  await assert.rejects(api.media.resolvePlayback({ episodeId: 'vknew1' }, {}), e => {
    assert.equal(e.code, 'CONTENT_LOCKED');
    assert.equal(e.extra.quota.limit, 10);
    assert.ok(e.extra.retryAfterSec > 0 && e.extra.retryAfterSec <= 86400);
    assert.match(e.message, /7 天/);
    return true;
  });
  n++;
}

// 4) 普通页面提到“最新视频”但没有额度文案 → 不能误锁
{
  const { api } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>普通</title><div id="player_one">最新视频列表 <video><source src="https://cdn.fixture.invalid/ok.mp4"></video></div>',
    guestPage: '',
  });
  const p = await api.media.resolvePlayback({ episodeId: 'vkok1' }, {});
  assert.equal(p.streams[0].url, 'https://cdn.fixture.invalid/ok.mp4');
  n++;
}

// 5) 账号正常打开带播放器的作品页 → 本地额度 +1
{
  const { api, storage } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>正常</title><div id="player_one"><video><source src="https://cdn.fixture.invalid/a.mp4"></video></div>',
    guestPage: '',
  });
  await api.media.resolvePlayback({ episodeId: 'vkok2' }, {});
  const st = asObj(await storage.get('91porn:quota:v1'));
  assert.equal(st.used, 1);
  n++;
}

// 6) 两小时内重看同一作品 → 直接用缓存地址，不再请求作品页
{
  const { api, calls } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>正常</title><div id="player_one"><video><source src="https://cdn.fixture.invalid/a.mp4"></video></div>',
    guestPage: '',
  });
  await api.media.resolvePlayback({ episodeId: 'vksame' }, {});
  const pageFetches = calls.filter(c => /view_video\.php/.test(c.url)).length;
  await api.media.resolvePlayback({ episodeId: 'vksame' }, {});
  assert.equal(calls.filter(c => /view_video\.php/.test(c.url)).length, pageFetches, 'cached replay must not reopen the video page');
  n++;
}

// 7) 额度跨天自动归零
{
  const { api, storage } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com', '91porn:quota:v1': JSON.stringify({ day: '1999-01-01', used: 10, limit: 10 }) },
    accountPage: '<title>正常</title><div id="player_one"><video><source src="https://cdn.fixture.invalid/a.mp4"></video></div>',
    guestPage: '',
  });
  await api.media.resolvePlayback({ episodeId: 'vknewday' }, {});
  const st = asObj(await storage.get('91porn:quota:v1'));
  assert.equal(st.used, 1, 'new day restarts the counter');
  n++;
}

// 8) 未识别的无播放器页面 → 报 UPSTREAM_CHANGED 且带正文摘要，方便下次直接定位结构
{
  const { api } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>ok</title><div class="notice">此内容需要完成手机验证后观看，请到个人中心处理。</div>',
    guestPage: '',
  });
  await assert.rejects(api.media.resolvePlayback({ episodeId: 'vkunknown' }, {}), e => {
    assert.equal(e.code, 'UPSTREAM_CHANGED');
    assert.match(e.message, /手机验证/);
    return true;
  });
  n++;
}


// 9) 不带「最新视频」四字的额度文案也要识别（站点模板会换说法）
{
  const variants = [
    '<div class="notice">注册未满7天的账号今日观看次数已用完，请明天再来。</div>',
    '<div class="notice">今日观看次数已达上限，注册满 7 天后自动解除。</div>',
    '<div class="notice">您今日的观看次数已用完，7 天后恢复不限次数。</div>',
  ];
  for (const notice of variants) {
    const { api } = harness({
      storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
      accountPage: '<title>ok</title>' + notice,
      guestPage: '<div class="video-container">' + GUEST_GATE + '</div>',
    });
    await assert.rejects(api.media.resolvePlayback({ episodeId: 'vkq' }, {}), e => e.code === 'CONTENT_LOCKED');
    n++;
  }
}

// 10) 只有 7 天、没有额度语义的普通页 → 不能误锁
{
  const { api } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>规则</title><div class="video-container">本片发布已满 7 天，注册用户可以看最新内容。<video><source src="https://cdn.fixture.invalid/z.mp4"></video></div>',
    guestPage: '',
  });
  const p = await api.media.resolvePlayback({ episodeId: 'vkz' }, {});
  assert.equal(p.streams[0].url, 'https://cdn.fixture.invalid/z.mp4');
  n++;
}


// 11) 真实门禁来自用户日志：账号「需要邮箱验证才能进行下一步操作」——不是额度、不是删片
const VERIFY = '<div class="notice">你需要邮箱验证才能进行下一步操作（请注意检查你的垃圾邮件设置）。验证发送到: 279494*****</div>';
{
  const { api } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>91porn</title>' + VERIFY,
    guestPage: '<div class="video-container">' + GUEST_GATE + '</div>',
  });
  await assert.rejects(api.media.resolvePlayback({ episodeId: 'vkverify' }, {}), e => {
    assert.equal(e.code, 'INTERACTION_REQUIRED');
    assert.match(e.message, /邮箱验证/);
    assert.ok(!/额度|限流/.test(e.message), 'must not blame quota');
    return true;
  });
  const d = await api.media.getDetail({ id: 'vkverify' }, {});
  assert.ok(!d.playlists[0].episodes[0].locked, 'email gate must reach playback resolution');
  assert.equal(d.playlists[0].episodes[0].lockReason, undefined);
  n++;
}
// 12) 未验证账号 + 7 天外作品 → 游客线路照常可播
{
  const { api } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>91porn</title>' + VERIFY,
    guestPage: '<title>旧片</title><div id="player_one"><video><source src="https://cdn.fixture.invalid/old2.mp4?st=y"></video></div>',
  });
  const p = await api.media.resolvePlayback({ episodeId: 'vkverify2' }, {});
  assert.equal(p.streams[0].url, 'https://cdn.fixture.invalid/old2.mp4?st=y');
  assert.match(p.streams[0].label, /游客/);
  n++;
}
// 13) 只有「邮箱」二字、没有验证语义的普通页 → 不能误判
{
  const { api } = harness({
    storage: { '91porn:accountOrigin:v1': 'https://sp2026.com' },
    accountPage: '<title>ok</title><div class="video-container">联系我们请发邮件到客服邮箱。<video><source src="https://cdn.fixture.invalid/m.mp4"></video></div>',
    guestPage: '',
  });
  const p = await api.media.resolvePlayback({ episodeId: 'vkmail' }, {});
  assert.equal(p.streams[0].url, 'https://cdn.fixture.invalid/m.mp4');
  n++;
}

console.log(n + ' quota cases passed (fixtures only; real account quota not verified)');
