import { run, check } from '../repair24-host.mjs';

await run('porna91', async (load) => {
  const card = '<div class="video-item"><a href="/comic/index/detail?video_key=1"><img alt="中性样本"></a></div>';
  const none = load(() => '<div id="search-results"><div class="dx-title">没有找到相关结果</div>' + card + '</div>');
  check((await none.api.search.search({ query: 'none' }, {})).items.length === 0, '零结果页的推荐不算结果');
  const some = load(() => '<div id="search-results"><div class="search-empty"><div class="dx-title">没有找到</div></div>' + card + '</div>');
  check((await some.api.search.search({ query: 'x' }, {})).items.length === 1, '隐藏模板不误判');
});
