# 91porn codec regression (2026-12-20)

Neutral synthetic MP4 metadata only; no video payload, real stream URLs, credentials, account operations or decryption. `cases.js` exercises the actual plugin factory through a fixture HTTP/storage adapter. Standalone QuickJS gets a minimal URL adapter; this is real QuickJS execution, not the Rust/iOS host or actual decoding.

Run from repository root (stdout is intentionally redirected):

```sh
node tests/91porn-codec20/run.mjs > /tmp/91codec-node.log 2>&1
qjs -m tests/91porn-codec20/run-qjs.js > /tmp/91codec-qjs.log 2>&1
```

Baseline differential:

```sh
git show bead33a:plugins/91porn.js > /tmp/91codec-baseline.js
HGHUB_PLUGIN_FILE=/tmp/91codec-baseline.js node tests/91porn-codec20/run.mjs > /tmp/91codec-baseline.log 2>&1
HGHUB_PLUGIN_FILE=/tmp/91codec-baseline.js qjs -m tests/91porn-codec20/run-qjs.js > /tmp/91codec-baseline-qjs.log 2>&1
```

Observed after review: patched Node and QuickJS **35/35 pass** (the original 28 plus seven review cases); baseline both **8 pass / 27 fail** (expected nonzero exit). With only the review filtering removed, the same suite is **30 pass / 5 fail**, directly reproducing the comment/raw-text candidate risk. Independent baseline checks retain ordinary H264 playback, true High10 rejection and unknown metadata behavior. Regression failures include arbitrary `avcC` text false positives, ignoring compatible declared sources, incorrect profile-to-depth claims, swallowed transport/cancellation errors, cached High10 bypass, refresh, and budget bounds.

Maximum whole-case wall time in the review run: Node 202 ms, QuickJS 217 ms, including a 64 KiB header made of 8192 minimal boxes. These are fixture measurements, not phone decoding or Rust-host timing.

The production probe is one `Range: bytes=0-65535`, `maxBytes:65536`, no retry, at most six seconds clamped to the remaining call deadline. Fresh page selection examines at most four already-declared candidates and stops on confirmed metadata compatibility. An incompatible cached candidate can add one preliminary probe before fresh selection (maximum five probes / 320 KiB requested); no guessed variant paths or automatic requests to permission-gated HD pages.

Only MP4 configuration/SPS prefix fields are parsed. This is codec metadata syntax, not cryptographic decoding. No new cryptographic code or changes to existing title/account/quota routines.
