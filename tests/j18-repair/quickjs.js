// Run from repo root: qjs -m tests/j18-repair/quickjs.js
import * as std from 'std';
const text = std.loadFile((std.getenv('HGHUB_PLUGIN_DIR') || 'plugins') + '/j18.js');
if (!text) throw Error('missing plugins/j18.js');
const factory = new Function(text.replace('export const meta =', 'const meta =').replace('export default function (hg)', 'function factory(hg)') + ';return factory;')();
class PluginError extends Error { constructor(code, message) { super(message); this.code = code; } }
let calls = 0;
const hg = {
  PluginError,
  http: { fetch: async req => { calls++; if (req.retry !== 0) throw Error('retry must be zero'); throw new PluginError('TIMEOUT', 'offline'); } },
  html: { parse() { throw Error('not reached'); } },
};
const api = factory(hg), ctx = { signal: { aborted: false } };
const started = Date.now();
const cats = await api.catalog.getCategories({}, ctx);
if (!cats.length || cats[0].id !== 'hot' || calls !== 1) throw Error('category fallback contract');
try { await api.home.getSections({}, ctx); throw Error('home should fail'); }
catch (e) { if (e.code !== 'TIMEOUT') throw e; }
if (calls !== 4) throw Error('home must make three bounded attempts');
const elapsed = Date.now() - started;
if (elapsed >= 1000) throw Error('QuickJS synchronous/offline path exceeded 1s: ' + elapsed + 'ms');
console.log('PASS J18 actual export QuickJS offline path ' + elapsed + 'ms');
