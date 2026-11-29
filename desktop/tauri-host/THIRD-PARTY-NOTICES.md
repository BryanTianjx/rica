# Third-party notices for the bundled runtime

(This file is tracked next to `tauri.conf.json`; the bundle itself is gitignored
because it is staged by the packaging flow — see `.gitignore`.)

The staged bundle ships third-party binaries inside the NSIS installer. Their
licenses apply to the redistributed copies; nothing in this repository modifies
them. (Audit remediation: the bundle carried no license inventory at all.)

| Component | Where | Upstream | License | Notes |
| --- | --- | --- | --- | --- |
| Chromium 159.0.8154.6 (`browsers/chromium-1255/chrome-win64/`) | managed browser runtime | chromium.org | BSD-3-Clause (plus per-component licenses collected in the binary's own `about://credits`) | staged by the browser-runtime pipeline; `version-manifest.json` must carry the component entry (`browser_runtime`) for every rebuild |
| FFmpeg build shipped inside the Chromium bundle (`browsers/chromium-1255/chrome-win64/ffmpeg-1013/`) | media demuxers | ffmpeg.org | LGPL-2.1+ (built without `--enable-gpl`; verify per rebuild) | redistributed unmodified with Chromium |
| `winldd` (`browsers/chromium-1255/chrome-win64/winldd/`) | loader dependency probe | Chromium distribution | per Chromium distribution terms | part of the Chromium staging set |
| Python 3.12.16 (`sidecar/runtime/python/`) | sidecar interpreter | python-build-standalone (astral-sh/python-build-standalone) | Python Software Foundation License 2.0 | `sidecar/runtime/provenance.json` pins the archive sha256 |
| Playwright driver + browsers.json (`sidecar/site-packages/playwright/`) | automation driver | microsoft/playwright | Apache-2.0 | its `licenses/` directory ships inside the package |
| pip packages under `sidecar/site-packages/` | sidecar dependencies | per project | per project (BSD/MIT/Apache-2.0 dominate) | inventory = the `.dist-info` metadata shipped beside each package |

## Rebuild checklist

1. `version-manifest.json` MUST record a `browser_runtime` entry (version,
   source URL, sha256 of the staged directory) — a rebuild that leaves
   `browser_runtime: null` must not ship. `scripts/windows_acceptance.ps1`
   treats a null entry as a blocking placeholder.
2. If the Chromium/ffmpeg staging flags change (e.g. a GPL build), re-verify
   the license column above before shipping.
