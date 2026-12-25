# Changelog

## 1.2.0 — 2026-12-25 (SnapVault Backup)

- Display name changed from SnapVault to **SnapVault Backup**; stable plugin `id` remains `snapvault-backup`, so existing installs, plans, credentials and recovery points update in place.
- Fixed legacy Aliyun OSS plans showing an empty Target type after the S3 target-type refactor. Option values now consistently use `local / aliyun / s3`; plans without `provider` normalize to `aliyun`, and saving/reopening keeps the correct selection.
- Includes the unified 1.1.2 feature set: stop/rollback backup, persistent incomplete-attempt recovery and warning, cleanup confirmation counts, single-run completion notice, S3-compatible Beta target type, and OS-mounted NAS path recognition.
- 13 test files / 64 tests pass; formal artifact name SnapVault Backup 1.2.0.

## 1.1.2 — 2026-12-23 (clickable overlay stop button)

- Fixed the progress-overlay **Stop backup** button appearing clickable but letting clicks pass through: the overlay root intentionally uses `pointer-events: none`, and the button did not override it. `.snapvault-progress-cancel` now sets `pointer-events: auto`, so clicking it reaches `cancelActiveBackup()` and aborts pre-commit upload work. The main-card Stop button was already outside the overlay and unaffected.
- Added a static regression assertion; 63 tests pass, typecheck/build pass. Cancellation still stops between files/uploads: the in-flight HTTP request may run until its own timeout before rollback completes.
- Added an experimental **S3-compatible object storage (Beta)** choice directly beside Local/NAS and Alibaba Cloud OSS in Target type. It uses AWS Signature V4; the existing Alibaba OSS native driver remains the default for old plans. Beta is explicitly labelled and must be tested on a non-critical bucket; real-provider validation and broader compatibility tests are still pending.
- Expanded the local target label to **Local folder / external drive / mounted NAS**. Windows UNC shares (`\\server\share\folder`) and OS-mounted SMB/NFS paths are recognized; OS/NAS client manages credentials. Direct SMB/WebDAV and real reconnect/performance acceptance remain separate future work.
- Added mounted-network-path unit coverage; 13 test files / 64 tests pass. No standalone Delete all backups action is planned: retention days + minimum recovery points + Clean up expired backups now cover the intended lifecycle.

## 1.1.1 — 2026-12-23 (backup cancellation, rollback and incomplete recovery)

- Backup progress overlay and expanded plan card now offer **Stop backup** during preparing/scanning/uploading. Cancellation stops further work, rolls back objects newly uploaded by that attempt when unreferenced by active or trashed manifests, and never deletes committed recovery points or shared objects.
- Runtime persists an `activeBackup` marker. Manual stop and ordinary failure record an incomplete attempt; an Obsidian exit/crash leaves the marker and the next startup warns that the previous backup is incomplete and asks for another backup soon. A successful commit clears the marker immediately and the main page clears the incomplete banner.
- Completed-task progress banners are announced once per run; language changes or other UI refreshes no longer replay “incremental backup complete”.
- Renewed retention wording: **Clean up expired backups now**. The confirmation dynamically reads current snapshots and shows expired-eligible vs protected recovery-point counts; completion reports removed count, freed bytes and protected count. It still only removes expired, non-minimum-count-protected data.
- Existing test suite: 63 tests across twelve files pass; typecheck/build pass. Generic S3-compatible storage, official mounted-NAS validation and their UI/docs changes remain planned for a later 1.2.0 milestone and are not included here.

## 1.1.0 — 2026-12-21 (plan import/export, transparent retention, bilingual README)

### Added — backup plan import / export

- Added **Import** and **Export** buttons beside **New backup plan**. Export opens a selection dialog with all plans checked by default, Select all / Clear all, live selected count and disabled-empty export.
- Versioned portable JSON (`snapvault-plan-export`, version 2) contains name, target config, backup profile, readable-folder mode, schedule and retention. `includesSecrets` is false by default and no credential provider is called. Opt-in `includeSecrets: true` adds `credentials` only to selected OSS plans and includes AccessKey ID, AccessKey Secret and optional Security Token as plain text with explicit UI warnings. Backup bytes, snapshot history, runtime history and backup-set IDs are never included. Legacy version-1 no-secret exports remain importable.
- Import uses the native local file picker (`.json`), then validates the whole document before changing anything. Malformed JSON, wrong format/version, malformed included credentials, empty/oversized lists, and any invalid plan reject the whole file. Valid imports preview each plan/target with checkboxes: all are selected by default and the user may select all, none, or any subset, including only one plan. Only selected plans are created with fresh IDs as **paused** plans; existing plans are never overwritten. Without included credentials OSS plans still require Edit + AccessKey before enabling; files that explicitly included credentials mark those OSS rows and save credentials to local SecretStorage only for checked plans the user confirms. `setPlanEnabled` still blocks OSS without stored credentials.
- Added `src/core/plan-transfer.ts`, `src/ui/plan-transfer-modal.ts`, core tests for export/import safety and static UI checks.

### Added — retention transparency and explicit purge

- `applyRetention` now reports pending trash recovery points, pending GC objects/bytes and trash manifests purged. Runtime records pending trash, pending GC and their bytes after each cleanup.
- Each expanded plan card shows `cleanupLine`: waiting-for-trash recovery points, objects waiting for GC, bytes they occupy, and last cleanup time. A clean result explicitly says nothing is waiting.
- Plan editor retention copy now states the real two-stage behavior: default 7-day trash grace + 7-day GC grace, only later successful backups (or manual purge) advance it; applies equally to local folders and Alibaba Cloud OSS; shared objects remain protected.
- Added danger-confirmed **Purge expired backups now / 立即彻底清理** (`purgeExpiredNow`, `applyRetention(..., { purgeAll: true })`). It skips both grace periods only for already-expired, non-minimum-count-protected recovery points, removes their readable folders, deletes unique hidden objects immediately, cleans orphan objects/markers, and keeps all retained/shared objects. It does not bypass OSS bucket versioning/WORM. Normal scheduled/manual backups keep the safety grace behavior.
- Expanded tests cover grace-stage statistics and force-purge retention of shared/retained data; OSS uses the same shared cleanup path and OSS object deletion/list timestamps (no live OSS credential test was available).

### Changed — README and UI

- README now separates **中文介绍** and an English introduction placed directly after it, with an English-interface screenshot and Chinese/English feature descriptions. Added the 1.1.0 import/export, pending-cleanup status and manual deep-purge explanations.
- Added `assets/screenshots/settings-overview-en.png` and refreshed the Chinese overview with 1.1.0 Import/Export toolbar. Homepage images are rendered previews using the actual 1.1.0 stylesheet and interface copy; plan editor/sponsor images remain Obsidian captures. Paths are demo values.
- English mode no longer repeats the long description: the English-only secondary paragraph is rendered only for Chinese/bilingual mode.
- 63 tests across twelve files; package/manifest/lockfile/docs version 1.1.0.

### Fixed — Import button did not open the file picker in Obsidian

- Root cause: the toolbar Import button was a `<button>` whose click handler created a `display:none` `<input type="file">` with `document.body.createEl()` and called a programmatic click. Obsidian/Electron did not grant file-picker activation to that detached hidden input, so clicking Import appeared to do nothing.
- Fix (same version 1.1.0): the visible Import control is now a `<label>` with a real native `<input type="file" accept=".json,application/json">` directly overlaid across the button area (`position:absolute; inset:0; opacity:0; cursor:pointer`). The user's click lands on the native file input itself, so Electron opens the file picker without a programmatic click.
- The mounted input is reused and its `value` is reset after each selection, allowing the same export file to be selected again. Existing validation/preview/modal flow is unchanged. Focus feedback is provided with `:focus-within`; keyboard activation works on the native file input.
- Static compliance tests updated to require the native label/input overlay and forbid the old programmatic click; 60 tests still pass. No version bump beyond 1.1.0.

### Updated — choose which plans to import, and opt-in sensitive credentials (same version 1.1.0)

- Import preview is now a selection dialog with checkboxes, Select all / Clear all, live selected count and a disabled-empty confirm button. All detected plans are checked initially but only checked plans are passed to `importPlanConfigurations`; the user can import just one plan. Unselected plans and their credentials are never stored.
- OSS rows in the import preview are labelled `含凭据 / Credentials included` or `需填写凭据 / Credentials required`; when included credentials exist, the notice warns that the file contains plain-text sensitive data and states that only checked confirmed plans store them in local Obsidian SecretStorage. Imported OSS plans with stored credentials can then be reviewed and enabled; every import still starts paused.
- Export dialog adds a **default-off** sensitive option: “Also export OSS access credentials (sensitive, off by default) / 同时导出 OSS 访问凭据（敏感，默认关闭）”. When off, no credential store is read and `includesSecrets:false`; when on, selected OSS plans with saved credentials include AccessKey ID, AccessKey Secret and Security Token (if any) as plain text. UI shows how many stored OSS credentials will be included and turns warning red; notice reminds user to store/delete the file securely. Local plans never include credentials.
- Core `buildPlanExport/serializePlanExport` accept optional `{ includeSecrets, getCredential }`; `parsePlanExport` accepts v2 boolean includesSecrets plus legacy v1 (must be false), validates included credential shape and target kind, maps credentials to new plan IDs, and returns them separately from normalized `BackupPlan` data. `SnapVaultPlugin.importPlanConfigurations(selectedPlans, credentialsByPlanId)` validates selected plans, stores only matching selected OSS credentials via `setOssCredential`, then persists paused plans.
- Added tests for default-off provider not being called, explicit opt-in credentials (including STS token), legacy v1 compatibility, malformed/misplaced credential rejection, selected-only runtime import and SecretStorage persistence. 63 tests across twelve files; manifest/package still 1.1.0.
- README, Privacy, usage guide, architecture, release checklist and submission guide updated to explain selective import and opt-in plaintext credential export. No version bump beyond 1.1.0.

## 1.0.2 — 2026-12-20 (author identity)

- **Public author is now StayCurrent:** `manifest.json` `author` changed from the generic placeholder “SnapVault Contributors” to `StayCurrent`, with `"authorUrl": "https://github.com/StayCurrent"`. `package.json` adds matching `author` and homepage; version/lockfile/versions/docs synchronized to 1.0.2.
- The plugin behavior/UI and funding configuration are unchanged from 1.0.1: Afdian fundingUrl remains configured, sponsor card remains an external link only, neutral homepage and compact accordion plans remain.
- Tests assert manifest author/authorUrl and package author at 1.0.2; 54 tests across eleven files.
- After publishing the new GitHub Release, the Obsidian listing may still show Owner/Attribution from the community directory profile. Set Profile → Display name to StayCurrent if it differs, and wait for the directory to scan the new release.
- README refreshed for public users: shortened from 236 lines / ~31 KB of engineering notes to 85 lines / ~7 KB focused on features, screenshots, quick start and key limits. Added three real Obsidian 1.16.1 / SnapVault 1.0.2 screenshots under `assets/screenshots/` (main settings, local-target plan editor, sponsor/info section); disclosed local demo paths were replaced with illustrative values. Long-form details remain linked in docs.

## 1.0.1 — 2026-12-20 (homepage palette, form visibility, sponsor area)

### Fixed

- **Language selector no longer wraps in English:** visible English label shortened from “Interface language” to “Language”; picker is non-shrinking (`flex: 0 0 auto`), label/select/options are `white-space: nowrap`, and the native select min-width increased to 112px. The optgroup option contrast fix from 0.6.5 remains.
- **Local target no longer shows OSS fields:** 0.6.7 changed target/schedule visibility to `.is-collapsed` classes, but the CSS only covered `.snapvault-form-subgroup`, not the target `.snapvault-form-group`. Added `.snapvault-form-group.is-collapsed { display:none }`; Local now shows only destination folder, OSS shows only its region/bucket/prefix/endpoint/credentials, and unselected schedule groups stay hidden too.

### Changed

- **No more deep-green homepage:** hero uses a neutral theme-aware light surface via Obsidian `--background-primary/--background-secondary` with a subtle cool-blue tint/border; removed all fixed dark-green background colors. Text/subtitle use theme variables, brand medallion is a small brand-colored tile, chips/toggles use theme surfaces.
- **New backup plan CTA color separated:** `.snapvault-btn.is-primary.is-add-plan` (both normal and empty-state creation buttons) uses a vivid cobalt-blue gradient `#2563eb → #1d4ed8` instead of teal, clearly distinct from teal info/plan icons and existing teal primary actions.
- **Main settings sponsor area:** `renderSponsorCard(page)` at the bottom of the main page renders a warm, clearly labelled optional “Buy the author a coffee / 请作者喝一杯咖啡” card only if manifest `fundingUrl` is a valid HTTPS URL. The button is an ordinary `<a target="_blank" rel="noopener noreferrer">` to the configured Afdian URL, with a “Voluntary · no features unlocked · no payment inside the plugin” note. No image/QR, iframe, payment form or payment data handling. README/Privacy/funding guide disclose this in-plugin static support link.
- Version 1.0.1 across metadata/build/docs. Tests: 54 across eleven files, including no-wrap language picker, local/OSS collapse rule, blue CTA/neutral hero tokens, and compliant sponsor-card external-link checks.

## 1.0.0 — 2026-12-20 (first stable release candidate)

### Added

- **Optional public support page:** `manifest.json` now includes `"fundingUrl": "https://afdian.com/a/staycurrent"`. Added `.github/FUNDING.yml` with the same Afdian custom URL, package `funding`, README support link/disclosure, Privacy disclosure, and a Chinese funding guide covering mainland-friendly options and configuration.
- Funding remains entirely voluntary and outside the plugin: no QR code, donate button, payment form, paid tier, feature lock, or payment-data handling is embedded. Obsidian Community listing/GitHub show the external link; users can choose to visit Afdian. The author still needs to add the same URL under community Profile → Funding links.
- Version promoted to **1.0.0** across manifest/package/package-lock/versions/docs/build banner. `minAppVersion` remains 1.11.4. Full bilingual descriptions/keywords stay in README/hero; manifest keeps the approved 217-character English description without the redundant word “Obsidian”.
- Tests updated to assert manifest/package/funding metadata exact URL and version 1.0.0; 53 tests across eleven files.

### Release notes

- This is the first stable release candidate intended for the Obsidian Community directory. Automated typecheck/build/tests pass; real OSS round-trip and a manual desktop UI smoke test remain maintainer release checks and must not be represented as completed by the author unless actually done.

## 0.6.8 — 2026-12-20 (calmer homepage, emphasized plans, funding guidance)

### Changed

- **Simpler deep-green hero:** removed the bright multi-radial mint glow and dotted overlay; the hero now uses one restrained deep forest-green gradient (`#173d3c → #1b4c47 → #1d5750`) with a subtle low-contrast border/shadow. Padding and muted English lead text were reduced slightly. The brand medallion and logo remain.
- **Backup plans are now the primary workspace:** moved the plan section directly below the hero (ahead of stats/disclaimer/info). Added a dedicated `snapvault-plans-section` highlighted panel, teal gradient archive icon, larger/tighter section title, and a live plan-count pill. The tinted background moved from the inner list to the outer section to avoid nested panels; card accent stripes, compact summary rows and click/keyboard accordion behavior remain. Mobile header becomes a two-column icon/copy grid with full-width New plan button.
- Added [Chinese funding guide](docs/赞助与Funding链接指南.md) covering compliant ways for a mainland developer to accept voluntary tips: 爱发电 as a mainland-friendly public support page, GitHub Sponsors if eligible, or Ko-fi/BMC where payment rails work. No in-app QR/payment UI was restored; manifest currently has no fundingUrl until a real public URL exists. Once provided: add `fundingUrl` in manifest, add same URL under community Profile → Funding links, optionally link in README, bump version and publish new GitHub Release.
- Documentation version references synced. Typecheck/build pass; 53 tests across eleven files still pass.

## 0.6.7 — 2026-12-20 (Obsidian automated-review errors fixed)

### Fixed — blocking automated checks

- **`obsidianmd/no-static-styles-assignment`:** removed every direct `.style.*` assignment from plugin source. Progress overlay visibility now uses `.is-visible`; progress bar width uses `setCssStyles`; plan-editor/settings visibility uses semantic classes. Regression scan asserts zero `.style.` usages under `src/`.
- **`obsidianmd/settings-heading` (Setting.setHeading):** all six direct `<h2>/<h3>/<h4>` creations in the settings tab now use `new Setting(containerEl).setName(text).setHeading()` through `renderSettingHeading`, with dedicated classes and overrides to preserve the brand, disclaimer, plan section, empty state, info-card, and privacy styling.
- **`obsidianmd/description-no-obsidian`:** manifest description shortened to 217 ASCII characters and removes the redundant word “Obsidian”: “Back up your vault on a schedule. Choose full-only or full plus timed incremental backups, local folders or Alibaba Cloud OSS storage, and automatic cleanup of old recovery points to protect your notes from data loss.” README/hero retain the full supplied bilingual descriptions.

### Also cleaned (non-blocking warnings/recommendations)

- Progress overlay constructs DOM exclusively with Obsidian `createDiv` helpers, not `document.createElement`.
- Restore filename validation uses a code-point control-character check instead of a regex containing `\u0000-\u001f`.
- Scheduler/source retry timers prefer `window.setTimeout`/`window.clearTimeout` in Obsidian with a Node-test fallback.
- Removed four CSS `!important` declarations in favour of specificity; removed one unnecessary runtime type assertion.
- Removed deprecated legacy schedule inputs (`incrementalMinutes`, `dailyFull`, `fullEveryDays`, `runFullOnStartup`) from the public `createBackupPlan` API and updated test callers to explicit `BackupSchedule` objects. Raw saved-data migration in `validateBackupPlan` still accepts old data.json fields safely.
- Remaining non-blocking findings: Node `fs` use is inherent to writing destinations outside the vault (documented in README/Privacy); GitHub artifact attestations are an optional provenance recommendation for the release workflow, not a submission error.

- Tests: 53 across eleven files (updated description/compliance assertions + new static-review regression test).

## 0.6.6 — 2026-12-20 (ribbon icon root cause + compact accordion plans)

### Fixed

- **Ribbon icon washed-out/transparent root cause:** Obsidian assigns a custom icon's ID (`snapvault-logo`) as a CSS class on the generated SVG. Our hero container used the same `.snapvault-logo` class, so its mint color, border, background, fixed 52px size and shadow were applied directly to the ribbon glyph. Renamed the hero container to `.snapvault-brand-logo`; no CSS targets the custom icon class now, so the filled upward-arrow-in-shield inherits Obsidian's normal theme-aware ribbon color and 16px icon sizing. The hero mark now sits in a coordinated 58px glass medallion with a 36px glyph, soft gradient and inset highlight matching the teal hero.

### Changed

- **Backup plans are visually distinct and compact.** The plan list now sits in a tinted, bordered teal-accent panel; each plan card has a teal left accent, stronger border/shadow and compact 60px summary row showing icon, name, status badge, target and a Details chevron.
- **Accordion details:** chips, full status/runtime lines, verification/retention info, errors and all action buttons are hidden by default. Click the plan header or focus it and press Enter/Space to expand/collapse; only one plan stays open at a time. Keyboard focus outline and `aria-expanded`/`aria-controls` are provided. Live progress/status updates continue to target the existing elements while collapsed; active state remains visible via the status badge.
- Updated English/Chinese section hint. Tests: 52 across eleven files (two new settings layout tests for CSS class isolation and collapsed/expanded behavior).

## 0.6.5 — 2026-12-20 (logo visibility + language picker fixes)

### Fixed

- **Ribbon/hero logo could appear blank or transparent.** The custom monochrome SVG previously depended on stroke-only outline attributes. It now uses solid filled geometry with explicit `fill="currentColor"` (shield ring via even-odd, filled upward arrow head and rounded shaft). This renders in Obsidian custom-icon consumers that ignore/reset stroke presentation attributes, while still adapting to light/dark themes. Brand PNG/SVG artwork is unchanged.
- **Chinese/English switch showed a white blank native dropdown.** The dark hero select inherited pale text into the system-white option popup. Options now set explicit dark text on white and a mint checked state; the select blurs before the asynchronous language persist + re-render so the native popup closes cleanly.
- Regression assertions updated for filled logo geometry and explicit language-option contrast. Version 0.6.5; still 50 tests across ten files.

## 0.6.4 — 2026-12-20 (brand mark + ribbon shortcut)

### Added

- **SnapVault logo:** a bright upward backup arrow protected inside a shield, set on a deep teal rounded tile with transparent corners. Brand artwork lives in `assets/`: `snapvault-logo.svg` (editable 512 unit vector master), `snapvault-logo-1024.png`, `snapvault-logo-512.png`, and canonical `snapvault-logo.png`; README displays the mark.
- **Left ribbon access:** `onload` registers a theme-aware monochrome `snapvault-logo` via Obsidian `addIcon` and adds it with `addRibbonIcon`; clicking opens SnapVault settings. The settings hero now uses the same custom mark instead of the generic Lucide shield. Ribbon lifecycle is plugin-managed; users may reorder/hide it through Obsidian and still use Settings/commands.
- Added English/Chinese ribbon tooltip and fallback notice. Community-directory listing artwork is uploaded separately under Manage entry → Edit listing (not a manifest field).
- Tests: 50 across ten files, adding logo asset dimensions/RGBA format, custom `currentColor` SVG, and ribbon registration checks.

## 0.6.3 — 2026-12-19 (storage-saving readable modes)

### Added

- **Optional changed-files-only readable folders for incrementals:** `delta-markdown` (“仅本次变化的 Markdown”) and `delta-all` (“仅本次变化的全部文件”). They are separate choices; existing `markdown` and `all` plans keep their complete-copy-per-recovery-point behavior and no existing plan is silently changed.
- In a delta mode, a **full** backup folder still contains the complete eligible file tree. An **incremental** folder publishes only files added at a new path or whose content hash/size differs from the immediately previous snapshot. This includes attachments only in `delta-all`; `delta-markdown` limits changes to `.md` files.
- Deletions and renames remain authoritative in the checksummed hidden snapshots: a renamed/new path appears as added, while deleted paths are absent and recorded in manifest stats/previous chain. A delta incremental with nothing eligible to publish creates no empty folder; settings shows a dedicated status instead of a nonexistent folder name.
- Tests cover full delta folders staying complete, modified/added/deleted/renamed behavior, attachment filtering, zero-change delta incrementals, and unchanged older folders/internal versions. 49 tests across ten files.
- Version 0.6.3; metadata/guide synced. Choose the new option in Edit plan → Readable backup folders. Existing OSS plan configured as `all` continues complete copies until the user changes it.

## 0.6.2 — 2026-12-19 (compatibility fix)

### Fixed

- **Existing recovery points from 0.3–0.5 are readable again.** v0.6.1 tightened `backupFolderName` validation to only the new compact form (`20261219172820123_全量`) but historical checksummed manifests still contain the earlier readable-folder names (`2026-12-19_17-28-20.123_全量`). Reading such a manifest failed with “恢复点清单缺少有效的备份文件夹名称。”, blocking incremental backups, verification, restore, and retention for older plans. The validator now accepts both formats; new folders and new manifests still always use the compact format. Legacy names remain unchanged so manifest checksums and old readable folders stay valid, and retention can remove matched legacy folders.
- Added regression coverage for accepting a checksummed legacy manifest, rejecting unsafe/traversal names, and rejecting type mismatches. Version 0.6.2; 48 tests across ten files.

## 0.6.1 — 2026-12-19 (community-directory submission candidate)

### Marketplace compliance

- **Manifest description shortened to 226 ASCII characters**, a single English line ending with a period, within Obsidian's 250-character submission limit. The complete supplied Chinese and English descriptions and keywords remain in README, the settings hero, and package metadata.
- **Removed the in-plugin WeChat Pay QR donation card** and its embedded PNG/source module/CSS/translation strings from the community-directory build. 0.6.1 has no payment flow, funding button, advertising, sponsorship or in-app donation solicitation; manifest has no `fundingUrl`. The production `main.js` no longer contains donation markers or the old bundled QR image.
- Updated README, privacy statement, Chinese guide, release checklist and submission guide to describe the free, no-solicitation build accurately. Historical changelog entries for older versions are left intact.
- Rebuilt release artifacts for 0.6.1 and added marketplace compliance tests (description length/format, version, no fundingUrl/donation assets/strings/CSS).

## 0.6.0 — 2026-12-19 (MVP candidate, unreleased)

### Scheduling model

- **Two strategies sharing one full schedule:** `仅全量备份` (full-only) and `全量 + 定时增量` (full + scheduled incremental). Both expose the same full backup method fields. Hybrid adds an incremental interval; full-only hides it and manual backup only offers full.
- **Two full methods:** 
  - `interval`: every N minutes/hours/days on a fixed grid anchored to the first startup/enable. Missed periods coalesce to one full; the grid does not drift. Anchor is stored in runtime `scheduleAnchorAt`.
  - `startup-catchup`: at each Obsidian/plugin start, if `fullEvery` has elapsed since the last successful full (or none), schedule one full after `startupDelaySeconds`. With 1 day this means “if no full has run today, catch it up after startup delay”; today's completed full makes a later same-day restart skip. Startup-driven only; pending timer is in-memory and cancelled by pause.
- **Incrementals counted from each full:** `incrementalEvery` uses minute/hour/day unit values; due slots are `lastFullSuccessAt + k × incrementalEvery`, not previous incremental completion time. The next full takes priority. Validation rejects incremental interval greater than full interval.
- **Unit dropdowns:** all full/incremental intervals are numeric input + minute/hour/day list. Startup delay remains seconds as previously requested.
- **Migration:** v0.5 schedules normalize to the new shape (`dailyFull`/`runFullOnStartup`/`fullEveryDays`/`incrementalMinutes`), with runtime `scheduleModelVersion=2` and one fresh grace/anchor. Saving never starts a backup.

### Chinese / English interface

- Added persisted `language: "zh" | "en"` in plugin settings. Settings hero has an interface-language selector (简体中文 / English) and re-renders immediately.
- English dictionary/localizer covers dashboard, plan editor, backup and restore dialogs, progress overlay, status and schedule formatting; dynamic messages use `tr(zh,en)`.
- The important disclaimer now has a complete English version, plus English profile/status/time descriptions and major notices.
- Manifest description remains bilingual as supplied earlier; README includes Chinese/English descriptions and keywords.

### Tests

- 47 tests across ten files: anchored interval grid/catch-up, startup-check due only after elapsed interval, incremental anchored to each full, invalid incremental>full, migration defaults, i18n/English disclaimer/language persistence.

## 0.5.0 — 2026-12-19 (MVP candidate, unreleased)

### Added / Changed

- **Compact numeric backup folder names:** `YYYYMMDDHHmmssSSS_全量` / `_增量`, e.g. `20261219172820123_全量`. This follows the supplied example `20261219172820XX_全量` (20261219 = 19 Dec 2026) and keeps the previously required full millisecond precision in place of the XX placeholder. The compact `YYYYMMDD` date convention is also applied to the default plan name (`知识库备份 20261219`), UI date-time display (`YYYYMMDD HH:mm:ss`), verification notices, and default restore-folder suffix (`YYYYMMDDHHmmss`). Note: the messages wrote “YYYYDDMM”, but that would contradict the concrete example and produce 20261912 for 19 Dec 2026; implementation uses the example’s year-month-day order. If year-day-month is truly intended, change `formatDateYmd`/`makeBackupFolderName` only.
- **Top-right floating progress percentage:** during backup, verify, or restore, `BackupProgressOverlay` appends a compact fixed card to `document.body` showing task title, large percent, progress bar, phase, processed/total count, and current path. It remains visible after closing SnapVault settings or switching views; shows 100% briefly on success then hides, hides on failure/cancel, and is removed on unload. Phase-weighted 0–100 mapping (preparing 2, scanning/uploading 5–84, sealing 88, readable publishing 90–97, cleaning 98, done 100; verify/restore ratio×100).
- **Full-only strategy with configurable days.** Plan schedule now supports `strategy: "full-only"` with `fullEveryDays` 1–3650. It never schedules increments, and manual backup shows only the full option. Hybrid daily-full+increment remains default. Post-save grace uses days for full-only, minutes otherwise.
- **Startup full backup option.** `runFullOnStartup` + `startupDelaySeconds` (1–86400, default 10) per plan: after every Obsidian app start/plugin load, an enabled plan runs one full backup X seconds later, even if post-save grace is active. In-memory one-shot scheduler wakes early for it; disabling the plan before due cancels that session’s startup task. It is not queued repeatedly.
- **Add/Edit plan dialog redesigned for breathing room:** wider modal (860px/96vw, max 90vh scroll), single-column label-above-control rows, full-width inputs/dropdowns, explicit overflow/white-space overrides so long Chinese descriptions and placeholders never clip, grouped card sections and new schedule visibility controls. Changed target wording to “备份到的目标文件夹”.
- **Bilingual plugin description** in manifest (plain-text Chinese + English) and README. Package keywords include 备份、全量、自定义、本地目录、远程OSS目录 plus English terms. Settings hero shows both descriptions.
- Full-only/startup scheduler tests, date-format assertions, progress mapping tests, description/keyword tests. 44 tests across nine files.

## 0.4.0 — 2026-12-19 (MVP candidate, unreleased)

### Fixed / Changed

- **Saving never runs or prompts a backup.** Removed the automatic “立即备份” dialog after saving a new plan. Saving/editing any plan (including an already-overdue plan with history) postpones its next automatic run to at least one interval from save time. The user must explicitly press “立即备份…” on the card and confirm the mode picker. One-time `saveGraceVersion=2` migration protects upgraded overdue runtime states.
- **Backup editor redesigned.** The Add/Edit plan dialog now has a branded header and six grouped card sections (Basic info, Backup destination, Backup content, Schedule, Retention & cleanup), iconography, concise hints, compact warning, status/footer and consistent buttons.
- **Exact wording change:** “本地文件夹” / earlier “备份到的目标目录” → **“备份到的目标文件夹”** in the plan editor, target display, validation messages, local target description and docs.
- **Prevents old bundled copies from writing back into backups.** The settings profile now excludes `.obsidian/plugins/snapvault-backup/**` and legacy `.obsidian/plugins/snapvault/**` (own plugin code/config) so opening an old backup copy as a vault cannot run SnapVault from inside the backup and overwrite the real backup target.
- Guidance added for the earlier symptom “no .md files saved”: it was caused by working in a backup copy (`…\MyObsidian-backups\tmp`) that still contained SnapVault 0.1.0, not the real `MyObsidian` vault running 0.3.0; the old copy kept writing legacy `vs-*` objects. Use the real vault with an empty/new destination folder and verify timestamp folders appear under the new version.

## 0.3.0 — 2026-12-19 (MVP candidate, unreleased)

### Added / Changed

- **Commercial-grade settings dashboard.** New gradient brand hero, version badge, three live summary tiles (enabled plans, latest successful backup, running health), structured plan cards with icons/status pills/metadata chips/state panel, grouped primary/secondary/ghost/danger actions, redesigned empty state, three informational cards, privacy block and refined donation card.
- **Prominent disclaimer.** A clearly visible “严正声明” card states that SnapVault is not an official Obsidian backup plugin, that version differences may cause backup errors, and that users must maintain their own backups and verify restores. Mirrored in README/Chinese guide.
- **Default plan name** is now `知识库备份 YYYY-MM-DD` using the local date.
- **Label changed** from “本地文件夹” to “备份到的目标文件夹” in the plan editor, target display, validation wording, and connected-target description.
- **Timestamped readable backup folders.** Every successful backup publishes a complete readable folder directly under the chosen destination, named local time with milliseconds + type, e.g. `2026-12-19_16-58-03.427_全量` or `_增量`. Older folders are immutable point-in-time copies. Default contains the complete original `.md` source tree; `all` copies every selected file; `off` disables new visible folders. Visible folders contain only user files — no manifests, hashes, state or other internal files.
- **Internal namespace.** Checksummed manifests, objects and trash now live under dot-prefixed `.snapvault/<backup-set-id>/`, never mixed into readable folders or shown in SnapVault lists. Retention deletes expired snapshots' readable folders too (idempotent retry), while internal trash/GC grace rules remain. Publish failures remove only the partial new folder and never invalidate the committed checksummed recovery point.
- **Manual backup flow de-confused.** Plan cards no longer expose direct “全量备份/增量备份” action buttons. **立即备份…** opens a mode picker where Full and Incremental are radio-style options with descriptions; nothing starts until “确定并立即备份”. A successful new-plan save opens that prompt only after confirmation. Saving a new/enabled plan no longer auto-runs instantly: first automatic run waits at least one interval (`firstBackupAfter`), while manual backup remains available immediately; success clears the grace.
- Manifest v1 now includes a validated `backupFolderName`; 0.2 `readableMirror` config migrates to `readableBackups` on load. This is an unreleased test-build layout change: old internal `vs-*` folders from 0.1/0.2 are not migrated automatically.
- 40 automated tests across eight files.

## 0.2.0 — 2026-12-19 (MVP candidate, unreleased)

### Added

- **Readable Markdown source mirror.** An optional extra copy below `<backup-set>/mirror/latest/` keeps the latest snapshot's original `.md` files with their original relative paths and `.md` extension, so notes can be opened/copied directly from OSS or a local folder without restoring first. Default: Markdown notes only; `all` also mirrors attachments; `off` disables updates.
- Mirror reconciliation after each successful backup: changed/new `.md` files are written from verified snapshot objects, unchanged files are reused, deleted/renamed-away paths are removed, and stale mode leftovers/orphans are cleaned only inside SnapVault's own mirror prefix. `mirror/state.json` is written last; lost state or damaged mirror content self-heals on the next successful backup.
- Separate mirror status/error reporting and a deep progress phase (`mirroring`). Mirror failures are warnings and never invalidate an already committed recovery point; the next backup retries reconciliation.

### Clarified

- Versioned objects have always stored each file's complete original bytes, one object per file; Markdown was never cut into chunks or converted. The hash/extension-less object names are a content-addressed storage layer. The readable mirror is an additional convenience layer; snapshots remain the authoritative versioned backup and restore source.
- 38 automated tests (one new end-to-end readable-mirror test covering source paths/bytes, changed/deleted/renamed notes, mode switches, damaged mirror and lost state).

## 0.1.0 — 2026-12-19 (MVP candidate, unreleased)

Initial implementation from the confirmed 1.0 scope.

### Added

- Desktop-only Obsidian plugin with settings UI, plan editor, restore dialog, confirmations, and command-palette “back up all enabled plans”.
- Complete snapshot manifests with canonical checksum, content-addressed SHA-256 objects, deduplication, full/incremental modes, and manifest-last commits.
- Local directory target with atomic writes and put-if-absent semantics.
- Native Alibaba Cloud OSS target (Signature V1, Content-MD5, pagination, prefix discovery, conditional put, error mapping) using Obsidian `requestUrl`.
- Obsidian `SecretStorage` credentials per plan; local device state stored outside the vault.
- Serialized scheduler: daily full, configurable incremental interval, catch-up coalescing, bounded retry backoff, pause/resume.
- Safe retention with minimum kept points, trash manifests, reference-protected objects, GC tombstones, grace period, and corrupt-manifest abort.
- Restore to a new/empty folder outside the vault, selected-path restore, staging, SHA-256/size verification, no overwrite of non-empty destinations.
- Deep verification that downloads and hashes every unique object.
- Plugin identity renamed from the working title to **SnapVault** (`snapvault-backup`), including manifest/UI text, local state directories, SecretStorage IDs, compact format identifiers and CSS class names. There was no released data to migrate.
- Free-forever positioning; optional static “请作者喝杯咖啡 ☕” WeChat Pay QR card at the bottom of the settings page. The supplied PNG is embedded unchanged, requires no network or payment integration, and unlocks nothing.
- Privacy, security, architecture, OSS policy, Chinese user guide, release checklist.
- 37 automated tests covering engine, local integration, failure injection, retention, OSS signer/transport, schedule, settings, credential wrapper, local state, plugin runtime orchestration, and donation-image integrity.

### Explicit limitations

- No end-to-end encryption in 1.0.
- No Baidu Netdisk adapter yet.
- Desktop only; automatic backups only while Obsidian is open.
- No in-place restore, no mobile, no standalone CLI restore.
- Whole-file memory upload; no multipart yet.
- Not yet live-tested against a real OSS bucket or inside an Obsidian GUI session.
