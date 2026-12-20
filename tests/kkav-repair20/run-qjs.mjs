import * as os from 'os';
globalThis.setTimeout = os.setTimeout;
import factory from '../../plugins/mwxk62.js';
import { runCases } from './cases.mjs';
import { parseHTML } from './html-shim.mjs';
await runCases(factory, parseHTML);
