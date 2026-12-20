# AVJB repair20 — HTTP stage diagnostics only

Run from repository root:

```sh
node tests/avjb-repair20/preflight.test.mjs
node tests/avjb-repair20/preflight.test.mjs --baseline
```

The current code passes 16 synthetic HTTP-boundary cases in Node and in the installed `qjs` executable (QuickJS 2024-01-13). The baseline `bead33a` deliberately fails the new host/stage diagnostic assertion in both engines. These are helper-level fixtures, with a minimal test-only URL shim, not the Rust HGhub host, native HTTP/TLS, iOS playback or decoder validation.

Coverage: manifest/segment HTTP 500 attribution; network context without query/path leakage; finite same-item candidate fallback; authentication, lock, rate-limit, unknown error and cancellation propagation; existing 18-second preflight cap; no empty success. Fixtures never fetch upstream, execute protected page/token decoding, or read real media/keys.

The patch does not repair an upstream 500 or certify playback. Live evidence and unresolved boundaries are recorded in `/root/hghub-avjb-hkdoll20-report.md`.
