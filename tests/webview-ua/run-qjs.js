import * as std from 'std';
import { run } from './cases.js';
// Standalone QuickJS lacks host URL; this adapter covers only fixture URLs.
globalThis.URL = class {
  constructor(value, base) {
    if (base && String(value).startsWith('/')) value = String(base).match(/^https?:\/\/[^/]+/)[0] + value;
    const m = String(value).match(/^(https?:\/\/([^/]+))([^?#]*)(\?[^#]*)?/);
    if (!m) throw Error('fixture URL');
    this.origin = m[1]; this.hostname = m[2]; this.pathname = m[3] || '/'; this.search = m[4] || ''; this.href = m[0];
  }
};
const load = id => new Function(std.loadFile(`plugins/${id}.js`).replace('export const meta =', 'const meta =')
  .replace('export default function (hg)', 'function factory(hg)') + '\nreturn factory;')();
try { await run(load); } catch (e) { console.log(e.message, e.stack); std.exit(1); }
