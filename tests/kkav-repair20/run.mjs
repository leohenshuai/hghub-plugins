import fs from 'node:fs/promises';
import { runCases } from './cases.mjs';
import { parseHTML } from './html-shim.mjs';
const source = await fs.readFile(new URL('../../plugins/mwxk62.js', import.meta.url), 'utf8');
const factory = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
await runCases(factory, parseHTML);
