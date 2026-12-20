# AVJB repair20 — HTTP stage diagnostics only

Run from repository root:

```sh
node tests/avjb-repair20/preflight.test.mjs
node tests/avjb-repair20/preflight.test.mjs --baseline
```

The current code passes 16 synthetic HTTP-boundary cases in Node and in the installed `qjs` executable (QuickJS 2024-01-13). The baseline `bead33a` deliberately fails the new host/stage diagnostic assertion in both engines. These are helper-level fixtures, with a minimal test-only URL shim, not the Rust HGhub host, native HTTP/TLS, iOS playback or decoder validation.

Coverage: manifest/segment HTTP 500 attribution; network context without query/path leakage; finite same-item candidate fallback; authentication, lock, rate-limit, unknown error and cancellation propagation; existing 18-second preflight cap; no empty success. Fixtures never fetch upstream, execute protected page/token decoding, or read real media/keys.

The patch does not repair an upstream 500 or certify playback. Live evidence and unresolved boundaries are recorded in `/root/hghub-avjb-hkdoll20-report.md`.

## Round 2: plain TS despite image/jpeg

```sh
node tests/avjb-repair20/plain-ts-mime.test.mjs
```

Factory-level synthetic regression runs in Node and the real `qjs` executable, preserving the 4000ms preflight timeout, 1024-byte Range and cancellation signal. A plain TS prefix mislabeled `image/jpeg` must remain the primary HLS candidate without transforms. This is a compatibility regression which the baseline already passes, not an old-fail/new-pass bug fix or a decoder test.

Separate live investigation on 2026-12-20 obtained only the first 64KiB of the same item's primary first segment: TS packet sync starts at byte zero (188-byte packets), not JPEG/PNG. Local ffprobe identified MPEG-TS, H.264 High 626x1080 and AAC-LC 44.1kHz stereo. Full unchanged plugin execution with a curl HTTP adapter returned the primary HLS using four requests and the original 4-second request budget; real-response replay also passed in QuickJS. No stripping, transforms or decryption were needed. These computer-side checks do not establish phone playback or permanent upstream recovery. Full evidence is in `/root/hghub-avjb20-round2-report.md`.
