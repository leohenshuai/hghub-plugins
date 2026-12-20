import * as std from 'std';
import { run } from './cases.js';
// Standalone QuickJS lacks host URL; this adapter covers only fixture URLs.
globalThis.URL = class {
  constructor(value) {
    const m = String(value).match(/^(https?:\/\/([^/]+))([^?#]*)(\?[^#]*)?/);
    if (!m) throw Error('fixture URL');
    this.origin = m[1]; this.hostname = m[2]; this.pathname = m[3] || '/'; this.search = m[4] || '';
  }
};
const source = std.loadFile(std.getenv('HGHUB_PLUGIN_FILE') || 'plugins/91porn.js');
if (!source) throw Error('missing plugin');
const factory = new Function(source.replace('export const meta =', 'const meta =').replace('export default function (hg)', 'function factory(hg)') + '\nreturn factory;')();
try { await run(factory); } catch (e) { console.log(e.stack); std.exit(1); }
