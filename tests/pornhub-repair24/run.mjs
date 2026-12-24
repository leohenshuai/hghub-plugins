import { run, check } from '../repair24-host.mjs';

await run('pornhub', async (load) => {
  const card = (k) => '<li class="videoBox"><div class="phimage"><a class="img" href="/view_video.php?viewkey=' + k + '"></a></div><span class="title"><a title="样本' + k + '"></a></span></li>';
  const none = load(() => ({ status: 404, data: '<div class="noResultsWrapper"></div><ul>' + card('menu') + '</ul>' }));
  check((await none.api.search.search({ query: 'none' }, {})).items.length === 0, '404 无结果返回空');
  const s = load(() => '<ul>' + card('menu') + '</ul><ul id="videoSearchResult">' + card('a') + '</ul>');
  const r = await s.api.search.search({ query: 'x' }, {});
  check(r.items.length === 1 && r.items[0].title === '样本a', '搜索只取结果容器');
  const c = load(() => '<ul>' + card('menu') + '</ul><ul id="videoCategory">' + card('b') + '</ul>');
  const l = await c.api.catalog.list({ categoryId: 'sy' }, {});
  check(l.items.length === 1 && l.items[0].title === '样本b', '分类只取列表容器');
});
