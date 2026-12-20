import fs from 'node:fs';
import {runRound2} from './round2-cases.js';
const source=fs.readFileSync(process.env.HGHUB_PLUGIN_FILE||'plugins/91porn.js','utf8');
const factory=new Function(source.replace('export const meta =','const meta =').replace('export default function (hg)','function factory(hg)')+'\nreturn factory;')();
await runRound2(factory);
