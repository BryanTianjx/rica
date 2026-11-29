# Changelog

All notable changes to this project are documented here. The format follows
Keep a Changelog, and the project adheres to Semantic Versioning. The license
for every release is MIT (see `LICENSE`), matching `license = "MIT"` in
`Cargo.toml`.

## [Unreleased]

No unreleased changes recorded in this file yet.

## [0.1.0] - 2026-11-23

First tagged release line of the Rust backend rewrite. Version, edition,
MSRV, license and repository are centralised in `[workspace.package]`;
`Cargo.lock` is committed.

### Added

- Toolchain pin: `rust-toolchain.toml` fixes `channel = "1.98.0"` with the
  `rustfmt` and `clippy` components and the `minimal` profile, so every gate
  runs on the compiler the baseline was measured with.
- Workspace of seven crates: `ica-domain`, `ica-application`, `ica-contracts`,
  `ica-infra`, `ica-api`, `ica-desktop`, `ica-server`, with a shared
  `[workspace.dependencies]` and `[workspace.lints]` inherited through
  `[lints] workspace = true` (SPE-BAS-002 §5.2/§8.5).
- Dependency and supply-chain policy: `deny.toml` (licenses / advisories /
  bans) plus a `cargo deny check` stage and a `security_scan` PASS merge
  blocker in `.github/workflows/quality-gate.yml` (§13.4/§15.3).
- Error handling: the core `ApplicationError` and `RepositoryError` types
  derive `thiserror::Error`; the `#[from]` bridge preserves their source chain
  while Display text and wire codes stay byte-identical (§10.1).
- Project metadata: MIT `LICENSE` and this changelog; `license` and
  `repository` inherited by all members (§5.2).
- Startup guard: `ica-server` refuses a non-loopback bind host at startup,
  with a unit test covering both the accepted and rejected cases (§13.1).

### Changed

- Wave R0 established the contract-verified positions read slice.
- Wave W1 added the message-list improvements (real totals, explicit-null
  422, consistent pagination) and the range/boundary gate cases.
- Wave W1.5 aligned route and query semantics with the frozen baseline;
  Wave W1.6 made the gate scope-sensitive (off-scope routes excluded by exact
  `(method, path)` plus drift guards).
- Wave W2 extended endpoint coverage; Wave W2.5 moved the transport-neutral
  contract source into `ica-contracts` and added the `ica-desktop` command
  layer (contract increment 0 — a pure refactor).
- Wave W3 delivered the drafts 8 + draft-groups 2 endpoints with cross-language
  capture; Wave W4 delivered the seven import/export/OCR endpoints with
  cross-language parity, including the single-transaction write ordering.
- Later slices added settings/AI-provider, auth, browser-extraction confirm,
  backup, OCR (RapidOCR PP-OCRv6 through `rapidocr-core`) and the Tauri IPC
  command layer; the desktop Tauri host remains a separate workspace and is
  not type-checked on Linux hosts without glib/WebKit.
- Rust commands in `scripts/check.py` now use `--locked` so CI and local runs
  resolve exactly the committed lockfile (§13.4).

## [Unreleased]

Everything after the 0.1.0 text line (55 commits, none of which were recorded
here until now — audit remediation), summarised by theme:

### Security hardening

- Full-tenant scoping landed for every business aggregate
  (`7ed36bf`, `a05c7a2` AUTH-01~10): positions, candidates, conversations,
  messages, send records, follow-ups, drafts, imports and extractions all run
  scoped SQL; the audit trail is attributed to the acting identity.
- 2026-11-29 audit remediation batch: MultiUser mode now fail-fasts on an
  empty `JWT_SECRET` (HS256 with the empty key was forgeable); the desktop
  window's `ica://` scheme carries a real CSP + `nosniff` (the conf value was
  dead for custom schemes); frontend tokens moved from localStorage to
  sessionStorage; a Host-header guard rejects DNS-rebinding requests;
  open self-join into an existing tenant is refused (explicit `tenant_id`
  required); the sidecar `allowed_hosts` policy is enforced at the Rust
  boundary, not just declared; bcrypt/token-signing failures propagate as
  errors instead of silently producing empty values.

### Fixed (correctness)

- `extract_json` no longer panics on multi-byte AI responses; the browser
  worker's stop check reads the parsed `cmd` field (a `fill` of the text
  "stop" no longer kills the session); OCR decode + model warm-up run on the
  blocking pool; concurrent import confirms can no longer double-insert
  messages (guarded status UPDATE); A/B comparison groups roll back committed
  siblings on failure; the browser POC spawns the worker with `kill_on_drop`
  and writes its three rows in one transaction.

### Changed

- Dependencies single-sourced in `[workspace.dependencies]` (jsonwebtoken,
  bcrypt, rand); `scripts/check.py`'s layering gate now also forbids the
  adapters' real drivers/clients (rusqlite, reqwest, bcrypt, jsonwebtoken,
  …) inside the guarded crates.
- Frontend: TypeScript `strict` enabled (already clean), oxlint config
  explicit, nginx carries baseline security headers, the tauri host runs an
  explicit lint floor and its AI defaults are neutral placeholders.
- `frontend/ui-reuse` metrics all green; r5 baseline frozen
  (`ui-reuse-baseline-r5-20261129.json`) and the gate runs `--strict`.
- `bundle-resources/THIRD-PARTY-NOTICES.md` added; `windows_acceptance.ps1`
  treats an unrecorded `browser_runtime` as a release blocker.

### Documentation

- README: layout (all 7 crates + tauri host), env-var table (18 variables the
  binary actually reads) and the authorization known-limitations section
  rewritten to the current, enforced state.

[Unreleased]: https://github.com/BryanTianjx/rica/compare/934914c...HEAD
<!-- There is no `v0.1.0` git tag: the 0.1.0 entry below records the text
     milestone only. Cut a real tag or move the entry under Unreleased —
     audit remediation note; the release link therefore points at the commit
     the 0.1.0 text was finished at, not a tag URL. -->
[0.1.0]: https://github.com/BryanTianjx/rica/compare/w4-done...934914c
