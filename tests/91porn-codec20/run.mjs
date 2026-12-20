import fs from 'node:fs';
import { run } from './cases.js';
const file = process.env.HGHUB_PLUGIN_FILE || 'plugins/91porn.js';
const source = fs.readFileSync(file, 'utf8');
const factory = new Function(source.replace('export const meta =', 'const meta =').replace('export default function (hg)', 'function factory(hg)') + '\nreturn factory;')();
await run(factory);
