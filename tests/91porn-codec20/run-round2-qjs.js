import * as std from 'std';
import {runRound2} from './round2-cases.js';
globalThis.URL=class{constructor(v){const m=String(v).match(/^(https?:\/\/([^/]+))([^?#]*)(\?[^#]*)?/);if(!m)throw Error('fixture URL');this.origin=m[1];this.hostname=m[2];this.pathname=m[3]||'/';this.search=m[4]||'';}};
const source=std.loadFile(std.getenv('HGHUB_PLUGIN_FILE')||'plugins/91porn.js');
const factory=new Function(source.replace('export const meta =','const meta =').replace('export default function (hg)','function factory(hg)')+'\nreturn factory;')();
try{await runRound2(factory);}catch(e){console.log(e.stack);std.exit(1);}
