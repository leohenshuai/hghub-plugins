# hkdoll repair20 — isolated CDN network boundary

```sh
node tests/hkdoll-repair20/network.test.mjs
```

Runs 10 synthetic error/cancellation cases in Node and the installed `qjs` executable. Only the existing `verifiedHls` helper is evaluated; the page/token decoding path is not executed. The test-only URL shim is not the native WHATWG URL implementation. This verifies current error handling, not a new playback repair or real TLS/playback success.

Normal TLS verification against the diagnosed host still fails with an expired certificate (notAfter 2026-09-19 15:25:29 GMT, rechecked 2026-12-20 UTC). No guessed node, TLS bypass, third-party replacement, media download or cryptographic analysis was performed. `plugins/hkdoll.js` is unchanged.
