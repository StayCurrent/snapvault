# Release checklist

Current state: **MVP candidate, not yet submitted to the Obsidian community directory.**

## Already done in this development pass

- [x] TypeScript strict type-check against official `obsidian@1.16.0` API types.
- [x] Production bundle built with esbuild (`main.js`, including readable-folder code; no embedded payment/donation image).
- [x] MIT license, manifest, versions file, `.gitignore`, package lock.
- [x] Automated tests: 63 passing across twelve test files. See README for coverage.
- [x] Readable backup folder tests: compact `YYYYMMDDHHmmssSSS_全量|增量` names, complete original `.md` trees per recovery point, unchanged older folders, no internal files in visible folders, Markdown-only/all modes, collision refusal, hidden `.snapvault` discovery, retention folder removal, and plugin-runtime automatic folder publishing.
- [x] Delta readable modes (`delta-markdown`, `delta-all`): full folders stay complete; incremental folders include only added/content-modified files relative to the previous manifest, exclude unchanged and deleted paths, include attachments only for `delta-all`, and create no empty folder when nothing qualifies. Existing complete modes were not changed.
- [x] Date format tests: compact `YYYYMMDD` date in backup folder names (example `20261219172820123_全量`), default plan names, status date/time displays, and restore destination suffix.
- [x] Strategy tests: full-only/interval never returns incremental; anchored interval grid and catch-up; incremental cadence counted from each full; incremental > full rejected; startup-check schedules only when the full interval elapsed, respects grace, and skips when a recent full exists.
- [x] Localization tests: Chinese/English `tr`, static dictionary lookup, full English important disclaimer, language preference normalization (unknown falls back to Chinese).
- [x] Brand logo assets: full-colour SVG, 512×512 and 1024×1024 RGBA PNGs, README mark; unit test verifies RGBA dimensions. Monochrome `currentColor` inner-SVG registered via `addIcon`, added as `addRibbonIcon`, reused by the settings hero.
- [x] Progress overlay tests: monotonic phase-weighted percentage for backup scanning/uploading/sealing/publishing/cleaning/done, plus verify/restore ratios.
- [x] Marketplace-compliant manifest description: single-line English, 217 characters (≤250), ends in a period, ASCII only and does not contain the redundant word “Obsidian” (2026-12-20 automated-review feedback). Full Chinese/English descriptions and keywords remain in README/package metadata.
- [x] Donation-card removal verified: no `donation-asset.ts`, no bundled QR PNG, no payment image/iframe/form. `main.js` contains no old donation markers. 1.0.0 configures the approved public support URL via manifest `fundingUrl` + GitHub FUNDING metadata; 1.0.1 renders an optional disclosed coffee sponsor card in the main settings page that only follows that HTTPS URL as an ordinary external link.
- [x] Scheduler tests for post-save grace: saving new or previously-successful overdue plans does not auto-run; manual remains available immediately. Runtime tests verify `saveGraceVersion=2` migration marker and clearing `firstBackupAfter` after success.
- [x] Own-plugin exclusion test: broader settings backups include other plugin code but skip `.obsidian/plugins/snapvault-backup/**` and legacy `.obsidian/plugins/snapvault/**` so an old backup copy cannot self-run and overwrite the target.
- [x] Local target full/incremental/restore/failure-injection/retention end-to-end tests using real temp directories.
- [x] OSS adapter tests against an in-memory transport plus independent official-format signature vector.
- [x] README, Chinese user guide, privacy statement, security policy, OSS RAM policy template, architecture notes.
- [x] Explicit disclosures: desktop/app-open limitation; no E2EE in 1.0; no Baidu; no telemetry; network destination.
- [x] Credentials in Obsidian `SecretStorage`; runtime state outside the vault.
- [x] No author-run backend, no telemetry SDK, no remote code, no auto-update.

## Must do before tagging a public release

- [ ] **Real Obsidian desktop smoke test.** Copy release files into a fresh test vault; switch 中文/English at the hero and confirm settings, plan editor, modals, dynamic status, progress overlay and the full English disclaimer. Open Add-Plan editor at normal/narrow widths and check dropdowns plus fixed-width value/unit inputs are not clipped. Test Full Only and Full+Incremental with each full mode (fixed interval and startup check), minute/hour/day unit combos, incremental>full validation, and startup check skipping when the interval has not elapsed. Confirm saves never start backups, progress remains after closing settings, and `.md` folder names stay compact numeric.
- [ ] **Real Obsidian UI visual QA.** Check light/dark themes, narrow/wide windows, modals, buttons, focus states, Chinese/English wrapping, and screenshot capture. The CSS was type-checked/bundled but not visually inspected inside Obsidian here. In particular confirm the fixed top-right overlay does not collide with Obsidian titlebar/window controls or notices at the tested window sizes.
- [ ] **Real OSS round-trip.** Test with a dedicated private test bucket and prefix-scoped RAM user: Test connection, first full, incremental, verify, restore, cleanup, wrong-key errors, revoked permission, expired/incorrect region, >1000 keys pagination if practical. Confirm canonical resource/signing against live service. Also verify timestamped readable folder writes with Unicode/space note names, older folders staying intact, retention folder deletion, and that `.snapvault/` internals never appear in SnapVault lists. Ideally test another region and a custom endpoint.
- [ ] **Large-file and long-run behavior.** Measure a vault with many small files and at least one large attachment. Decide whether 1.1.0 must get multipart/streaming before public release; do not market multi-GB attachments as supported while whole-file memory upload remains.
- [ ] **Real clock/sleep tests.** Sleep/wake, clock change, long app closure, two plans due together, one task running when another is due. Confirm no burst, retry, notices, and state.
- [ ] **Windows/macOS/Linux support matrix.** Verify each advertised OS; retain only tested systems in README wording. Path/case behavior, external drives removed mid-run, read-only folders.
- [ ] **Dependency and license review.** Confirm `fast-xml-parser` license/transitive dependencies, pin/review audit output, check bundle contains no secrets/local paths/sourcemaps in production.
- [ ] **Independent OSS signer review or migration to V4.** Alibaba recommends V4; V1 is still documented as supported. Decide whether V1 is acceptable for 1.0 or implement and test V4 before release.
- [ ] **Security review of manifest/restore/retention paths.** Fuzz/malicious manifest cases, Unicode/case collisions, Windows reserved paths, symlinks in target/destination, partial failures, huge counts; confirm no traversal and no unbounded memory where avoidable.
- [ ] **Portability gap decision.** 1.1.0 has no standalone CLI restore. Before broad promotion, either ship/document a tested offline restore route or clearly label plugin dependency.
- [ ] **Fix documentation links after GitHub publication.** README links assume this repository layout; add real issue/security contact, repository URL and author identity.
- [x] **Donation/funding compliance for the submission build.** The earlier in-app WeChat Pay QR card and bundled image were removed in 0.6.1. The plugin is free with no paid tiers, payment flow, ads, or account requirement. 1.0.0 adds only the public Afdian support URL `https://afdian.com/a/staycurrent` to manifest `fundingUrl`, `.github/FUNDING.yml`, package metadata and README/Privacy disclosure. 1.0.1 displays an optional static sponsor card within SnapVault's own settings UI using only that external URL; no QR, payment form, iframe or tracking is embedded. README and Privacy clearly disclose it; author still must add the same URL under community Profile → Funding links.
- [ ] **Screenshots/demo.** Add real screenshots from the Obsidian UI once smoke-tested; do not fabricate them.

## Community-directory submission mechanics

Reference: [Obsidian Developer policies](https://docs.obsidian.md/community-directory/developer-policies), [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), [Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin), [Store secrets](https://docs.obsidian.md/plugins/guides/secret-storage).

- [ ] Public GitHub repository with source, README, MIT LICENSE, issue tracker, security reporting route.
- [ ] Verify manifest: id `snapvault-backup` (lowercase/hyphens, not containing `obsidian`, not ending `plugin`), name not implying official affiliation, description accurate, author real, `isDesktopOnly: true`, `minAppVersion: 1.11.4` for SecretStorage.
- [ ] Keep `manifest.json`, `package.json`, `versions.json`, git tag, and GitHub release version in sync (currently `1.1.0`).
- [x] 1.1.0 transfer checks: export all/selected uses versioned JSON; sensitive OSS credentials (AK ID/Secret/optional token) are excluded by default and only explicit opt-in writes them plaintext for selected OSS plans. Import preview uses checkboxes so only the chosen one/multiple plans are created paused with fresh IDs; no overwrite occurs. Files with included credentials store them only for selected confirmed OSS plans in SecretStorage; otherwise OSS requires manual credentials before enabling. Legacy v1 exports remain readable. Explicit deep purge skips both grace periods only for expired unique data while protecting retained/shared objects.
- [ ] GitHub release assets include `main.js`, `manifest.json`, `styles.css` (if omitted, users get unstyled UI). Tag matches manifest.
- [ ] Confirm build is reproducible from clean checkout and dependencies; consider provenance/attestation.
- [ ] Re-read current official policies at submission time. No obfuscation, no client telemetry; disclose network use and privacy; no financial solicitation in the submission build; use Obsidian network/secret APIs; no self-updater.
- [ ] Submit through the official Obsidian Community directory flow. Respond to automated/human review feedback and publish a new release if fixes are requested.

## Nice to have after 1.0

- Optional client-side end-to-end encryption (independent design; key recovery; not a 1.0 gate).
- Multipart upload/resume and streaming downloads for very large objects.
- In-place restore with explicit pre-restore snapshot and conflict preview.
- Standalone restore CLI and independent archive export.
- Periodic automatic sample verification with visible health state.
- S3-compatible/WebDAV adapters, then re-evaluate Baidu Netdisk after platform/quota review.
- External daemon/system scheduler for backups while Obsidian is closed.
- Advanced GFS retention tiers, per-plugin configuration include list.
