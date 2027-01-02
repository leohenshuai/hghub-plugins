import fs from 'node:fs';
import { run } from './cases.js';
const modules = {};
for (const id of ['mrds', '91porn'])
  modules[id] = (await import('data:text/javascript;base64,' + fs.readFileSync(`plugins/${id}.js`).toString('base64'))).default;
await run(id => modules[id]);
