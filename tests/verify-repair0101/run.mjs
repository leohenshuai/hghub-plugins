import { run, check } from '../repair24-host.mjs';
await run('mrds', async (load) => {
  const gate = '<title>Loading</title><script>var v=sessionStorage.getItem("mdchn");document.cookie="mdv="+n</script>';
  const p = load(() => gate);
  let code; try { await p.api.home.getSections({}, {}); } catch (e) { code = e.code; }
  check(code === 'INTERACTION_REQUIRED', '验证页报需要交互');
  check(p.api.auth.getMethods().methods[0].id === 'web-verify', '提供网页验证入口');
});
await run('hanime', async (load) => {
  const p = load(() => '<video><source data-src="https://v.example/a.mp4" size="720"><source data-src="https://v.example/b.mp4" size="1080"></video>');
  const r = await p.api.media.resolvePlayback({ episodeId: 'https://hanimeone.me/watch?v=1' }, {});
  check(r.streams.length === 2 && r.streams[0].height === 1080, '读取 data-src 并高清在前');
});
