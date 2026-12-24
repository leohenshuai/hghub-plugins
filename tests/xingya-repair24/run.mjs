import { run, check } from '../repair24-host.mjs';

await run('xingya', async (load) => {
  const h = load((r) => r.url.includes('/v3/search')
    ? { status: 200, data: { data: { theater: { search_data: [{ id: 1, title: '中性样本' }] } } } }
    : { status: 200, data: { data: { token: 'fixture' } } });
  for (const q of ['中文 词', '重生', 'a&b']) {
    const r = await h.api.search.search({ query: q }, {});
    check(h.requests[h.requests.length - 1].body.json.text === q, '查询词原样进入 JSON');
    check(r.items.length === 1, '结果解析');
  }
});
