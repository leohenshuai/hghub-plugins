import fs from'node:fs';import os from'node:os';import path from'node:path';import{spawnSync}from'node:child_process';
const sources=Object.fromEntries(['91porn','porna91'].map(id=>[id,fs.readFileSync(new URL('../../plugins/'+id+'.js',import.meta.url),'utf8')]));
const code=`const SOURCES=${JSON.stringify(sources)};\n`+String.raw`
class PluginError extends Error{constructor(code,message){super(message);this.code=code;}}
function factory(id){return new Function(SOURCES[id].replace('export const meta =','const meta =').replace('export default function (hg)','function factory(hg)')+';return factory;')();}
globalThis.URL=class{constructor(u){const m=u.match(/^(https?:\/\/([^/]+))([^?]*)(\?.*)?$/);if(!m)throw Error('fixture URL');this.origin=m[1];this.hostname=m[2];this.pathname=m[3]||'/';this.search=m[4]||'';}};
let n=0;function check(ok,msg){if(!ok)throw Error(msg);n++;}
for(const saved of [false,true]){
 const hg={PluginError,endpoint:{current:{url:'https://sp2026.com'}},storage:{get:async()=>saved?'https://sp2026.com':null},http:{fetch:async()=>({ok:true,status:200,data:'<title>fixture</title><div id="player_one"><b>New videos are for logged-in members only. Guests can watch videos older than 3 days.</b></div>'})}};
 try{await factory('91porn')(hg).media.resolvePlayback({episodeId:'a95d42ea6405dcc1cbc6'},{});throw Error('must reject');}catch(e){check(e.code===(saved?'AUTH_EXPIRED':'AUTH_REQUIRED'),'English login boundary');}
}
let calls=0;const p=factory('porna91')({PluginError,codec:{base64Decode:()=>new Uint8Array(16)},crypto:{aesDecrypt:()=>{calls++;return new Uint8Array([255,216,255,224,0]);}}});
const jpeg=new Uint8Array([255,216,255,224,0]);let o=p.transformResource({name:'cover-image',data:jpeg});check(o.data===jpeg&&o.contentType==='image/jpeg','plain jpeg passthrough');check(calls===0,'plain not decrypted');
o=p.transformResource({name:'cover-image',data:new Uint8Array(16)});check(o.contentType==='image/jpeg'&&calls===1,'native AES result image validated');
try{p.transformResource({name:'cover-image',data:new Uint8Array(0)});throw Error('empty success');}catch(e){check(e.code==='UPSTREAM_ERROR','empty rejects before AES');}
check(calls===1,'empty did not reach native crypto');console.log(n+' QuickJS language/image boundary checks passed (AES bridge mocked)');
`;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hghub-1130-qjs-')),f=path.join(dir,'test.mjs');fs.writeFileSync(f,code);const r=spawnSync('qjs',['-m',f],{encoding:'utf8'});process.stdout.write(r.stdout||'');process.stderr.write(r.stderr||'');fs.rmSync(dir,{recursive:true,force:true});process.exit(r.status??1);
