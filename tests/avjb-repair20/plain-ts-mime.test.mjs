// Factory-level regression: a plain MPEG-TS segment mislabeled image/jpeg must not be rejected.
// Synthetic packet bytes only; not an audio/video fixture or a decoder test.
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
const source=fs.readFileSync(new URL('../../plugins/avjb.js',import.meta.url),'utf8').replace('export const meta','const meta').replace('export default function (hg)','function createPlugin(hg)');
const harness=`
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
const URL=class{constructor(s,base){this.href=/^https:/.test(s)?s:base.slice(0,base.lastIndexOf('/')+1)+s;this.hostname=this.href.split('/')[2];}};
let calls=[];
const signal={aborted:false};
const hg={PluginError,http:{fetch:async r=>{
 calls.push(r);
 if(r.signal!==signal)throw Error('signal lost');
 let data,headers={};
 if(calls.length===1)data='const PLAYER_CSRF="synthetic-csrf";';
 else if(calls.length===2)data={defaultKey:'Line3',sources:[{key:'Line3',url:'https://primary.example/index.m3u8'},{key:'Line1',url:'https://backup.example/index.m3u8'}]};
 else if(calls.length===3){if(r.timeoutMs!==4000||r.retry!==0)throw Error('manifest budget');data='#EXTM3U\\n#EXTINF:1,\\nfirst.ts\\n#EXT-X-ENDLIST\\n';}
 else if(calls.length===4){if(r.headers.Range!=='bytes=0-1023'||r.timeoutMs!==4000||r.retry!==0)throw Error('range/budget');data=new Uint8Array(1024);for(let i=0;i<data.length;i+=188)data[i]=0x47;headers={'content-type':'image/jpeg','content-range':'bytes 0-1023/171456'};}
 else throw Error('unneeded request');
 return {ok:true,status:calls.length===4?206:200,url:r.url,data,headers};
}}};
(async()=>{const api=createPlugin(hg);const result=await api.media.resolvePlayback({mediaId:'48815/bf567a038b103b7305d9aa4e1a5b4d09',episodeId:'48815/bf567a038b103b7305d9aa4e1a5b4d09',reason:'play',codecs:['h264']},{signal,deadline:Date.now()+30000});if(result.streams[0].url!=='https://primary.example/index.m3u8'||result.streams[0].transforms||calls.length!==4)throw Error('TS primary rejected or transformed');console.log('PASS full AVJB factory accepts plain TS with image/jpeg; original budget, Range and signal retained');})().catch(e=>{console.log('FAIL '+e.message);globalThis.fixtureFailed=true;});
`;
const context=vm.createContext({console,Uint8Array,setTimeout});vm.runInContext(source+harness,context);await new Promise(r=>setTimeout(r,100));if(context.fixtureFailed)process.exitCode=1;
const tmp='/root/hghub-avjb20-round2-ts-qjs.js';fs.writeFileSync(tmp,source+harness.replace(/console\.log/g,'print'));const out=execFileSync('qjs',[tmp],{encoding:'utf8'});process.stdout.write('QuickJS: '+out);if(out.includes('FAIL '))process.exitCode=1;
