import { run, check } from '../repair24-host.mjs';

await run('xhamster', async (load) => {
  const props = [1, 2].map((n) => ({ pageURL: 'https://zh.xhamster.com/videos/s' + n, title: '样本' + n, duration: 65 }));
  const dom = '<div class="thumb-list__item"><a class="video-thumb__image-container" href="/videos/s1"><img class="thumb-image-container__image" alt="样本1"></a></div>';
  const page = (data) => dom + '<script>window.initials=' + JSON.stringify(data) + ';</script>';
  const list = load(() => page({ layoutPage: { videoListProps: { videoThumbProps: props } } }));
  const home = await list.api.home.getSections({}, {});
  check(home.items[0].items.length === 2, '首页读 initials');
  const l = await list.api.catalog.list({ categoryId: (await list.api.catalog.getCategories({}, {}))[0].id }, {});
  check(l.items.length === 2 && l.items[0].badge === '01:05', '分类读 initials');
  const s = load(() => page({ searchResult: { videoThumbProps: props } }));
  check((await s.api.search.search({ query: 'x' }, {})).items.length === 2, '搜索读 initials');
});
