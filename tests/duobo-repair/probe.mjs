// Opt-in live status/header checks only. No media body is downloaded, saved or displayed.
import fs from 'node:fs';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
if (!process.argv.includes('--live')) {
  console.error('Run explicitly with --live; output contains technical metadata only.');
  process.exit(2);
}
const source = fs.readFileSync(new URL('../../plugins/duobo.js', import.meta.url), 'utf8');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(source.replace('export const meta =', 'const meta =').replace('export default function (hg)', 'function factory(hg)') + ';globalThis.selected={key:SEED.map["8686"][0][0],BUCKET,SITE,UA};', sandbox);
const { key, BUCKET, SITE, UA } = sandbox.selected;
const exact = BUCKET + '/uploads/' + key.split('/').map(encodeURIComponent).join('/');
const cases = [
  ['wp-post', SITE + '/wp-json/wp/v2/posts/8686?_fields=id,date', true, 'HEAD'],
  ['bucket-list', BUCKET + '/?list-type=2&max-keys=1&prefix=uploads%2F', true, 'HEAD'],
  ['exact-stream', exact, true, 'HEAD'],
  ['exact-stream-no-referer', exact, false, 'HEAD'],
  ['bucket-host-root', 'https://sgp1.vultrobjects.com/', true, 'HEAD'],
  ['bucket-list-get', BUCKET + '/?list-type=2&max-keys=1&prefix=uploads%2F', true, 'GET'],
  ['exact-stream-range-get', exact, true, 'GET'],
  ['exact-stream-range-get-no-referer', exact, false, 'GET'],
];
const results = [];
for (const [name, url, referer, method] of cases) {
  // --head enables curl's header-only transfer behavior even when --request GET
  // sends a real GET request. Do not replace this with a normal GET to /dev/null.
  const args = ['-sS', '--max-time', '15', '--head', '--request', method, '--user-agent', UA, '-D', '-', '-o', '/dev/null'];
  if (referer) args.push('-H', 'Referer: ' + SITE + '/');
  if (method === 'GET' && name.includes('stream')) args.push('-H', 'Range: bytes=0-65535');
  args.push('-w', '\nPROBE\t%{http_code}\t%{content_type}\t%{remote_ip}\t%{time_total}\t%{size_download}', url);
  const r = spawnSync('curl', args, { encoding: 'utf8' });
  const [headers, metrics = ''] = (r.stdout || '').split('\nPROBE\t');
  const [status, type, peer, seconds, bodyBytes] = metrics.split('\t');
  const row = { name, method, referer, status: +status, type, peer, seconds: +seconds, bodyBytes: +bodyBytes, exit: r.status,
    retryAfter: headers.match(/^retry-after:\s*(.*)$/im)?.[1]?.trim() || null };
  results.push(row);
  console.log(JSON.stringify(row));
  if (r.status !== 0 || +bodyBytes !== 0) throw new Error('Header-only probe failed; no further requests made');
}
const report = { timestamp: new Date().toISOString(), sampleId: '8686',
  urlShape: { origin: new URL(exact).origin, prefix: '/pan.duobo.vip/uploads/', encoded: true, keySegments: key.split('/').length }, results };
fs.writeFileSync('/root/duobo-probe-results.json', JSON.stringify(report, null, 2) + '\n');
