import { run, check } from '../repair24-host.mjs';

await run('haose', async (load) => {
  const h = load(() => '<ul><li class="all-video-card"><a href="/video/1/" title="样本"></a></li></ul><a class="site-pager__step" href="/video/page/2/" rel="next">next</a>');
  const r = await h.api.catalog.list({ categoryId: 'video' }, {});
  check(r.items.length === 1, '列表解析');
  check(r.next === '2', 'a[rel=next] 给出下一页');
});
