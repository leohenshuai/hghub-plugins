import { run, check } from '../repair24-host.mjs';

await run('avjb', async (load) => {
  const card = (n) => '<div class="item"><a href="https://avjb.com/video/' + n + '/s' + n + '/" title="样本' + n + '"></a></div>';
  const page = (inside) => '<div id="list_videos_videos_list_search_result_items">' + inside + '</div><div>' + card(9) + '</div>';
  const none = load(() => page(''));
  check((await none.api.search.search({ query: 'none' }, {})).items.length === 0, '零结果时推荐区不算结果');
  const some = load(() => page(card(1)));
  const r = await some.api.search.search({ query: 'x' }, {});
  check(r.items.length === 1 && r.items[0].title === '样本1', '只读结果容器');
});
