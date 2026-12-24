import { run, check } from '../repair24-host.mjs';

await run('mrds', async (load) => {
  const h = load(() => '<div class="empty-state-block">无结果</div>');
  const r = await h.api.search.search({ query: 'none' }, {});
  check(r.items.length === 0 && r.next === null, '空状态页返回空而不是报错');
  const bad = load(() => '<html><body>parked</body></html>');
  let code = '';
  try { await bad.api.search.search({ query: 'x' }, {}); } catch (e) { code = e.code; }
  check(code === 'UPSTREAM_CHANGED', '无内容标记的页面仍报错');
});
