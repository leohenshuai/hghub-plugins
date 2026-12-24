import { run, check } from '../repair24-host.mjs';

await run('porny', async (load) => {
  const none = load(() => ({ status: 404, data: '<div id="resultPage"><p>未找到相关内容</p></div>' }));
  check((await none.api.search.search({ query: 'none' }, {})).items.length === 0, '404 无结果页返回空');
  const bad = load(() => ({ status: 404, data: '<p>error</p>' }));
  let code = '';
  try { await bad.api.search.search({ query: 'x' }, {}); } catch (e) { code = e.code; }
  check(code === 'UPSTREAM_ERROR', '普通 404 仍报错');
});
