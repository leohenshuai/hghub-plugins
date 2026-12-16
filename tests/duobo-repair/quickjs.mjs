// Run the unchanged duobo plugin in real QuickJS with neutral cached fixtures.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const source = fs.readFileSync(new URL('../../plugins/duobo.js', import.meta.url), 'utf8');
const program = `import * as os from 'os';\nconst SOURCE=${JSON.stringify(source)};\n` + String.raw`
globalThis.setTimeout=os.setTimeout;globalThis.clearTimeout=os.clearTimeout;
const create=new Function(SOURCE.replace('export const meta =','const meta =').replace('export default function (hg)','function factory(hg)')+';return {factory,meta};')();
class PluginError extends Error{constructor(code,msg){super(msg);this.code=code;}}
let passed=0;function check(value,msg){if(!value)throw Error(msg);passed++;}
const key='2026/11/19/technical sample+百分号%#&.mp4';
function host(){const data=[{ts:Date.now(),stat:{files:1,posts:1,matchedPosts:1,unmatched:0}},[[42,'2026-11-19','技术夹具',0,[],'']],[],{42:[[key,1024,1]]}].map(JSON.stringify);return {PluginError,storage:{get:async k=>k==='idx:n'?4:k==='idx:sizes'?[1,1,1,1]:data[Number(k.split(':')[1])]},http:{fetch:async()=>{throw Error('Unexpected network');}}};}
check(create.meta.defaultHeaders.Referer==='https://duobo.vip/','keep Referer');
check(create.meta.allowInsecureHttp!==true,'HTTPS unchanged');
for(const reason of ['play','preload','refresh']){const api=create.factory(host());const result=await api.media.resolvePlayback({mediaId:'42',episodeId:'0',playlistId:'main',reason},{});const stream=result.streams[0];check(stream.url==='https://sgp1.vultrobjects.com/pan.duobo.vip/uploads/'+key.split('/').map(encodeURIComponent).join('/'),'single encoding '+reason);check(stream.headers.Referer==='https://duobo.vip/','stream Referer '+reason);check(stream.format==='progressive'&&stream.kind==='media','format '+reason);}
const api=create.factory(host());const d=await api.media.getDetail({id:'42'},{});check(d.playlists[0].id==='main'&&d.playlists[0].episodes[0].id==='0','episode identity');
try{await api.media.resolvePlayback({mediaId:'42',episodeId:'9'},{});throw Error('must reject');}catch(e){check(e.code==='NOT_FOUND','not found code');}
console.log(passed+' QuickJS actual-plugin cached resolution checks passed');
`;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'duobo-qjs-'));
try {
 const file=path.join(dir,'test.mjs');fs.writeFileSync(file,program);
 const r=spawnSync('qjs',['-m',file],{encoding:'utf8',timeout:30000});
 process.stdout.write(r.stdout||'');process.stderr.write(r.stderr||'');
 if(r.error)process.stderr.write(r.error.message+'\n');
 process.exitCode=r.status??1;
} finally {fs.rmSync(dir,{recursive:true,force:true});}
