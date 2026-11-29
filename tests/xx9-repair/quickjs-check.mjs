// Generates a temporary standalone QuickJS check. Run: node tests/xx9-repair/quickjs-check.mjs
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
let src=fs.readFileSync(new URL('../../plugins/xx9.js',import.meta.url),'utf8').replace('export const meta','const meta').replace('export default function (hg)','function createPlugin(hg)').replace('  return {\n    home:','  return { __lineWorks: lineWorks,\n    home:').replace("    const km = body.match", "    const parseStart = Date.now();\n    const km = body.match").replace('    const rs = await Promise.all(jobs);','    maxSync = Math.max(maxSync, Date.now() - parseStart);\n    const rs = await Promise.all(jobs);');
const tail=`
let maxSync=0;
const line='#EXTINF:3.008356,\\nhttps://cdn.example/20261129/90048762/hls/26K290R49580496535689/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx/index0.ts\\n';
const manifest='#EXTM3U\\n#EXT-X-KEY:METHOD=AES-128,URI="https://cdn.example/key"\\n'+line.repeat(1900)+'#EXT-X-ENDLIST\\n';
class PluginError extends Error{constructor(code,msg){super(msg);this.code=code;}}
const api=createPlugin({PluginError,http:{fetch:async r=>({ok:true,status:200,data:r.responseType==='text'?manifest:new Uint8Array(r.url.endsWith('/key')?16:1024)})}});
(async function(){for(let i=0;i<5;i++){if(!await api.__lineWorks('https://cdn.example/index.m3u8',{}))throw Error('preflight false');}print('manifest='+manifest.length+' bytes; QuickJS max synchronous parse='+maxSync+'ms');if(maxSync>=1000)throw Error('sync limit exceeded');})();
`;
const file='/tmp/xx9-repair-quickjs.js';fs.writeFileSync(file,src+tail);console.log(execFileSync('qjs',[file],{encoding:'utf8'}));
