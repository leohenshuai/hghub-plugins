// Manual, intentionally small live probe: one category request plus at most three home requests.
import fs from 'node:fs/promises';
import { makeHost } from '../../../hghub-audit/host.mjs';
const source = await fs.readFile(new URL('../../plugins/j18.js', import.meta.url), 'utf8');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
const api = factory(makeHost()), ctx = { signal: new AbortController().signal };
for (const [name, call] of [
  ['catalog.getCategories', () => api.catalog.getCategories({}, ctx)],
  ['home.getSections', () => api.home.getSections({}, ctx)],
]) {
  const t = performance.now();
  try {
    const r = await call();
    console.log(JSON.stringify({ method: name, elapsedMs: Math.round(performance.now() - t), ok: true, count: (r.items || r).length }));
  } catch (e) {
    console.log(JSON.stringify({ method: name, elapsedMs: Math.round(performance.now() - t), ok: false, code: e.code, message: e.message }));
  }
}
