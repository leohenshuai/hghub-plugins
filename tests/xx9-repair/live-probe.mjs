// Opt-in real work probe (not a whole-site audit). Never prints JWT/accessToken/AES keys/signed URLs.
// node tests/xx9-repair/live-probe.mjs [1752678]
import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {makeHost} from '/var/minis/shared/hghub-audit/host.mjs';
process.env.HG_PLUGIN='xx9-repair-probe'; // reuse visitor, do not repeatedly register
const run=promisify(execFile),hg=makeHost(),data=new Map();
let seq=0;
const dir=fs.mkdtempSync('/tmp/xx9-live-');
hg.http.fetch=async req=>{
 const out=dir+'/'+(++seq),headers={...req.headers};let body=req.body;
 if(body?.json!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body.json);}
 const args=['-sS','-L','--proto','=https','--proto-redir','=https','--compressed','-m',String((req.timeoutMs||15000)/1000),'-D',out+'.h','-o',out+'.b','-w','%{http_code} %{url_effective} %{time_total}','-X',req.method||'GET'];
 for(const[k,v]of Object.entries(headers))args.push('-H',k+': '+v);
 if(body!==undefined){fs.writeFileSync(out+'.request',body);args.push('--data-binary','@'+out+'.request');}
 args.push(req.url);let result,error;
 try{result=await run('curl',args,{maxBuffer:1<<20});}catch(e){result=e;error=e;}
 const [code,url,seconds]=String(result.stdout||'000').trim().split(' '),status=Number(code);
 const raw=fs.existsSync(out+'.b')?fs.readFileSync(out+'.b'):Buffer.alloc(0);
 console.log(JSON.stringify({host:new URL(req.url).host,stage:req.url.includes('/fast-endecode/')?'API':req.responseType==='text'?'manifest':req.headers?.Range?'first-segment':'key',status,bytes:raw.length,seconds,timeoutMs:req.timeoutMs,curlError:error?.code}));
 if(error||!status)throw new hg.PluginError(error?.code===28?'TIMEOUT':'NETWORK','TLS/网络/安全重定向失败');
 data.set(req.url,raw);
 return{ok:status>=200&&status<300,status,url,headers:{},data:req.responseType==='bytes'?new Uint8Array(raw):raw.toString('utf8')};
};
const src=fs.readFileSync(new URL('../../plugins/xx9.js',import.meta.url),'utf8');
const api=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default(hg);
const id=process.argv[2]||'1752678';
try{
 const detail=await api.media.getDetail({id},{});
 const start=Date.now(),pb=await api.media.resolvePlayback({mediaId:id,episodeId:'0',playlistId:'main'},{});
 const stream=pb.streams[0],manifest=data.get(stream.url)?.toString('utf8');
 if(!manifest?.startsWith('#EXTM3U')||!manifest.trim().endsWith('#EXT-X-ENDLIST'))throw Error('missing complete VOD manifest');
 const durations=[...manifest.matchAll(/#EXTINF:([\d.]+)/g)].map(m=>Number(m[1])),duration=durations.reduce((a,b)=>a+b,0);
 const keyRef=manifest.match(/#EXT-X-KEY:[^\n]*URI="([^"]+)"/),seg=manifest.split('\n').find(l=>l&&!l.startsWith('#'));
 const key=keyRef&&data.get(new URL(keyRef[1],stream.url).href),fragment=data.get(new URL(seg,stream.url).href);
 if(!key||key.length!==16||!fragment?.length)throw Error('key/first fragment absent');
 const ivHex=(manifest.match(/IV=0x([a-fA-F0-9]{32})/)||[])[1]||'0'.repeat(32);
 const cipher=crypto.createDecipheriv('aes-128-cbc',key,Buffer.from(ivHex,'hex'));cipher.setAutoPadding(false);
 const prefix=Buffer.concat([cipher.update(fragment.subarray(0,fragment.length-fragment.length%16)),cipher.final()]);
 if(prefix[0]!==0x47||prefix[188]!==0x47||prefix[376]!==0x47)throw Error('first fragment is not decryptable MPEG-TS');
 const expected=detail.playlists[0].episodes[0].durationSec;
 if(expected&&Math.abs(expected-duration)>3)throw Error('duration does not match requested work');
 console.log(JSON.stringify({result:'verified',mediaId:id,serverId:stream.serverId,host:new URL(stream.url).host,segments:durations.length,duration,expectedDuration:expected,manifestBytes:Buffer.byteLength(manifest),keyBytes:key.length,firstFragmentBytes:fragment.length,tsSync:[prefix[0],prefix[188],prefix[376]],resolveMs:Date.now()-start}));
}catch(e){console.error(JSON.stringify({result:'failed',code:e.code||'VERIFY_FAILED',message:e.message}));process.exitCode=1;}
