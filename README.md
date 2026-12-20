<p align="center">
  <img src="assets/snapvault-logo.png" width="132" height="132" alt="SnapVault logo: an upward backup arrow inside a protective shield">
</p>

# SnapVault

**Verifiable, versioned backups for Obsidian vaults — not another sync tool.**

SnapVault creates scheduled snapshots of your vault in a folder you choose or in your own Alibaba Cloud OSS bucket, keeps a restorable history, and makes restore a first-class feature. It is a desktop-only Obsidian community plugin, built to be open source and auditable.

### Plugin description / 插件描述

**中文：** 一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。备份目标支持本地目录、阿里云 OSS 等远程存储，同时支持自动清理过期备份，守护你的笔记文件，降低文件丢失风险。

**English:** A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules. You can back up your vault to local folders, remote storage such as Alibaba Cloud OSS, and set automatic cleanup for outdated backups to protect your notes from data loss.

**关键词 / Keywords:** 备份、全量、自定义、本地目录、远程OSS目录 / backup, full, custom, local folder, remote OSS directory.

> **Status: 1.0.1 release candidate for the Obsidian Community directory.** The core backup/restore/retention engine, local target, OSS target (tested against an in-memory OSS-compatible transport), credential storage, scheduler logic, and UI all build and pass the automated test suite. It is **not yet published in the Obsidian Community directory**. Before submitting, a maintainer still needs to complete a live test against a real OSS bucket and a manual smoke test inside Obsidian desktop; see [Release checklist](docs/RELEASE-CHECKLIST.md).

> **严正声明 / Important disclaimer:** SnapVault is **not** an official Obsidian backup plugin and has no affiliation, partnership, or endorsement from Obsidian. Version differences across Obsidian, operating systems, plugins, or cloud services can still cause backup or restore errors. You must keep your own day-to-day backup habits and periodically verify restore; do not rely on this plugin as your only safeguard against data loss.

[中文使用指南](docs/使用指南.md) · [上架 Obsidian 社区目录指引](docs/上架Obsidian社区插件指南.md) · [GitHub 上传完整教程](docs/GitHub上传完整教程.md) · [赞助与 Funding 链接指南](docs/赞助与Funding链接指南.md) · [Architecture](docs/ARCHITECTURE.md) · [Privacy](PRIVACY.md) · [OSS RAM policy template](docs/OSS-RAM-POLICY.md) · [Security](SECURITY.md)

## What it does

- **Full and incremental snapshots.** The first backup is always full. Choose **Full only**, or **Full + scheduled incremental** where each incremental is counted from the latest successful full. Every successful run creates a **complete recovery point** with a full manifest, not a patch that must be replayed in order.
- **Content-addressed, deduplicated storage.** Files are SHA-256 addressed. Renamed or unchanged attachments are not uploaded again. A full backup re-reads and re-checks every included file and repairs missing or wrong-sized objects.
- **Browsable folders with complete or changed-only modes.** The existing `markdown`/`all` choices publish a complete source tree for every recovery point. New optional `delta-markdown`/`delta-all` choices publish a complete tree in `_全量` folders but only added or content-modified files in `_增量` folders relative to the previous recovery point—avoiding repeated copies of unchanged notes/attachments in OSS. All folders use compact numeric names such as `20261219172820123_全量/Notes/Plan.md`; internal checksum data stays in `.snapvault/`.
- **Flexible schedules with day/hour/minute units.** Both strategies share the same full settings: either a fixed interval anchored to first startup/enable, or a startup check that runs a full after X seconds when the chosen interval has elapsed since the last full (1 day means “check today; catch up if no full has run today”). Hybrid adds an incremental interval counted from each full; it cannot exceed the full interval.
- **Chinese / English interface.** Choose 简体中文 or English in the settings hero. The plugin settings page, plan editor, restore/backup dialogs, progress card, and the important disclaimer all have an English version.
- **SnapVault brand mark and ribbon shortcut.** The logo is an upward backup arrow protected inside a shield. `assets/snapvault-logo.svg`, `assets/snapvault-logo-512.png`, `assets/snapvault-logo-1024.png`, and `assets/snapvault-logo.png` provide the full-colour brand artwork for the README and Obsidian Community listing. In the app, a theme-aware monochrome version is registered with `addIcon` and placed on Obsidian's left ribbon with `addRibbonIcon`; clicking the SnapVault icon opens its settings. Users can still reorder or hide it through Obsidian's ribbon controls, so the Settings entry and command palette remain available.
- **Distinct, space-saving plan workspace.** Since 0.6.6 plan cards have compact summary rows, expand on click/Enter/Space, one at a time. 0.6.8 moved the backup-plans section directly below the hero and added a teal accent icon, larger title, live count pill and dedicated highlighted panel. 1.0.1 replaces the deep-green hero with a neutral, theme-aware light surface, gives the blue New plan CTA its own action color distinct from teal info icons, and fixes the language label wrapping and local-vs-OSS field grouping. Cards keep their teal left accent, stronger expanded shadow and all actions inside the collapsed body.
- **Always-visible progress.** While a backup, verification, or restore runs, a compact percentage/progress card is pinned to the top-right of the Obsidian window via `document.body`, so it remains visible after closing SnapVault settings or switching views.
- **Two targets in 1.0.** A local/external/NAS-mounted folder, or Alibaba Cloud OSS using your own private bucket and least-privilege RAM credentials.
- **Restore without overwriting your vault.** Restore an entire snapshot or selected paths into a **new folder outside the current vault**. Bytes are downloaded into a staging directory and verified before anything is published. Your live vault is never modified.
- **Safe retention.** Expired recovery points go to a recoverable trash first, their visible readable folders are removed, shared objects stay while any kept manifest references them, and unreferenced objects get a tombstone and are physically deleted only after the grace period. The newest `minPoints` successful recovery points are never removed for age.
- **Verification.** A deep verification downloads every unique object again and checks its SHA-256 and size. The status area distinguishes “last upload succeeded” from “last recovery verification passed.”
- **Local-first and private by design.** No telemetry, no analytics, no author-operated server, no remote code. Credentials use Obsidian's `SecretStorage`.

## Free plugin

**SnapVault is free.** Every backup, verification, retention, and restore feature works without payment, an account, a license key, or a donation. There are no paid tiers or feature gates.

Since 0.6.1, the community-directory build has intentionally removed the earlier in-plugin WeChat Pay QR donation card and its bundled image. There is no payment integration, paid tier, license key, QR code, or payment form. Version 1.0.1 configures the optional public support page through the allowed channels: `manifest.json` → `"fundingUrl": "https://afdian.com/a/staycurrent"` and [`.github/FUNDING.yml`](.github/FUNDING.yml). The main settings page also shows a small optional sponsor card that reads that manifest URL and opens Afdian in the browser as a plain external link. Sponsoring is entirely voluntary, does not unlock any feature or purchase a service, and does not affect backup/restore functionality.

Optional support: [请 SnapVault 作者喝杯咖啡 / Buy the author a coffee on Afdian](https://afdian.com/a/staycurrent). Never send payment details through the plugin—it has no payment form or payment-data handling.

## What 1.0 deliberately does not do

These are confirmed product boundaries, not bugs:

- **It is not sync.** There is no two-way sync, conflict merge, or automatic write-back to your vault.
- **Desktop only.** The manifest sets `isDesktopOnly: true`. Mobile is not supported.
- **Only scheduled while Obsidian is open.** A community plugin has no timer when the app is closed. Missed runs coalesce into one catch-up run on the next launch. If you need backups while Obsidian is closed, use the local target plus an external scheduler in a future release — SnapVault does not claim that today.
- **No end-to-end encryption in 1.0.** Backups are stored as readable files/content in the selected target protected by your target account and transport HTTPS. Anyone with access to an OSS bucket can read notes, attachments, filenames, and device metadata. Use a private bucket and least-privilege credentials, or use a local target. A future optional E2EE enhancement is not part of this release.
- **No Baidu Netdisk.** The consumer cloud-drive adapter is deferred until after 1.0.
- **No in-place destructive restore.** Restore always targets a new/empty folder outside the open vault. You then open that folder as a separate vault in Obsidian and inspect it before copying anything you need.
- **No multipart uploader yet.** Each file is read into memory and uploaded as one OSS `PutObject`. Very large single attachments can hit memory, request-size, or provider single-object limits. This is an MVP limitation to address before promoting very large binary vaults.
- **No incremental binary diff.** Incremental storage optimization is per complete file object. Editing one large attachment uploads that attachment again.
- **No symlink following, and no live database hot-backup.** Symlinks/junctions are skipped with a warning. Third-party plugin `data.json` and caches are excluded from the settings profile.

## Install for testing (not yet in the community directory)

Requirements: Obsidian desktop **1.11.4 or newer** (for `SecretStorage`). Windows, macOS, or Linux.

1. Build the plugin from source or use the release assets (`main.js`, `manifest.json`, `styles.css`).
2. In your **test vault**, create the folder:
   `<Vault>/.obsidian/plugins/snapvault-backup/`
3. Copy `main.js`, `manifest.json`, and `styles.css` into that folder.
4. In Obsidian: **Settings → Community plugins → Reload** and enable **SnapVault**.
5. Open SnapVault's settings tab. Start with a local target on a **separate test vault** before trying a real vault.

Please do not test unreviewed early builds on your only copy of important notes.

## Set up a backup plan

1. Click **Add backup plan**.
2. Choose a target:
   - **Backup destination directory:** an absolute local path outside the vault (for example an external drive or a NAS mount). The plugin refuses targets that are inside or contain the vault.
   - **Alibaba Cloud OSS:** fill region (for example `cn-hangzhou`), bucket, optional prefix, optional HTTPS endpoint, and a RAM user's AccessKey ID/Secret. The bucket should be private. The key is stored in Obsidian's `SecretStorage`, never in `data.json`.
3. Choose the scope. The recommended default is **Notes and attachments**. The optional settings scope includes safe `.obsidian` configuration but skips `workspace*.json`, caches, every `.obsidian/plugins/<id>/data.json` (these often hold tokens), and SnapVault's own plugin folder (`.obsidian/plugins/snapvault-backup/**` and legacy `snapvault/**`). It does not promise to include every plugin setting.
4. Choose **Readable backup folders**:
   - **Complete Markdown source** (`markdown`) or **Complete all files** (`all`) publishes a complete tree for every point, including unchanged bytes in each incremental. `all` duplicates attachments every time and uses the most space.
   - **Changed Markdown only** (`delta-markdown`) or **Changed files only** (`delta-all`) publishes the complete tree for full snapshots, but an incremental folder contains only files added or whose content changed relative to the immediately previous snapshot. Use `delta-all` if changed attachments should also be copied; `delta-markdown` limits the visible delta to `.md`. This is the storage-saving choice for OSS.
   - **Off** publishes no new readable folder; checksummed snapshots remain complete and restorable. Existing plans are not migrated automatically—you must choose one of the new delta options in Edit plan to reduce future copies. The plan name defaults to `知识库备份 YYYYMMDD`, for example `知识库备份 20261219`.
5. Choose a schedule strategy: **Full only** or **Full + scheduled incremental**. Both use the same full settings:
   - **Fixed interval**: from the first start/enable, run a full every chosen number of minutes, hours, or days.
   - **Startup check**: at each Obsidian start/plugin load, if the chosen full interval has elapsed since the last successful full (or no full exists yet), run one full after the startup delay in seconds (1–86400). With a 1-day interval this checks whether a full has run today and catches up if not. This mode only triggers at startup; it does not run full backups while Obsidian stays open indefinitely.
   - For **Full + scheduled incremental**, also enter an incremental interval in minutes/hours/days. It is measured from each successful full. It cannot exceed the full interval.
   - Set retention days and minimum kept recovery points; the fixed grace period is 7 days.
6. Use **Test connection**. It lists the prefix, then writes, reads back, and deletes one small probe under the configured prefix.
7. Click **确认保存 (Confirm and save)**. Saving never starts a backup and never opens a backup prompt — for either a new or an edited plan. It only closes the editor and postpones the next automatic run to at least one interval from the save time. To back up now, explicitly click **立即备份…** on the plan card; there choose **全量备份** or **增量备份** as options and confirm. There are no direct full/incremental action buttons on the card.
8. Run **Verify recovery point** after the first successful backup.

### OSS permissions

See [docs/OSS-RAM-POLICY.md](docs/OSS-RAM-POLICY.md) for a minimal RAM policy template. The adapter needs to list objects under its prefix, read/write/delete objects, and inspect object metadata. It uses OSS Signature V1 over HTTPS with per-request `Content-MD5`. Never use an Alibaba Cloud root account AccessKey in the plugin.

## How backup and restore work

Layout below the configured backup destination directory / OSS prefix:

```text
20261219165803427_全量/             # visible readable backup folder (default Markdown mode)
  Notes/Plan.md
  Notes/Folder/Another note.md
20261219172803500_增量/             # complete Markdown tree for that later recovery point
  ...
.snapvault/                         # internal namespace; never shown in SnapVault's backup lists
  <backup-set-id>/
    snapvault-set.json
    snapshots/<timestamp>-<f|i>-<random>.json
    objects/sha256/<first2>/<sha256>
    trash/snapshots/...             # manifests waiting out the grace period
    trash/gc/...                    # tombstones for unreferenced objects
```

### Timestamped backup folders and Markdown source files

The internal snapshot store has always held each file's complete original bytes, one object per file keyed by SHA-256. Markdown is never chunked, rendered to HTML, or rewritten. `objects/sha256/**` is the checksummed, deduplicated source of truth for history and Restore.

For direct browsing, SnapVault supports two kinds of visible folders. The original choices publish a complete folder per backup; 0.6.3 added optional changed-only folders for incrementals:

- Folder name = compact local calendar stamp + time with milliseconds + backup type: `YYYYMMDDHHmmssSSS_全量` / `_增量`, for example `20261219172820123_全量`. The `YYYYMMDD` date part follows the requested example `20261219` = 19 December 2026. A manual full backup uses `_全量`; an incremental run uses `_增量`. The first backup is always full; requesting incremental without history is promoted to full and its folder says `_全量`.
- Default `markdown` publishes **every recovery point** as a complete tree of original `.md` files with original relative paths and `.md` extensions. The bytes are read from that snapshot's verified objects. Attachments stay in the checksummed snapshot store and are not duplicated in Markdown-only folders.
- `all` publishes every file in that point's selected scope, including attachments. Since every recovery point gets its own complete folder, this repeats attachment bytes each run and uses much more space; use it only when that cost is acceptable.
- `delta-markdown` keeps a **full** folder complete (all eligible `.md`), but an **incremental** folder contains only `.md` files that are new at a path or differ in content hash/size from the immediately previous snapshot. Unchanged notes are not copied again.
- `delta-all` behaves like `delta-markdown` but includes all selected file types; changed attachments are copied only in the incremental folders where they changed. Full folders still contain the complete selected tree.
- In both delta modes, deletions have no file to copy and renamed paths appear as new paths. Deletions, renames and the complete point-in-time state remain authoritative in the hidden checksummed manifest/object store; restore/verify never depend on visible folders. If an incremental delta has nothing eligible to copy, no empty folder is created.
- `off` publishes no visible folder for new backups; checksummed snapshots still work. Existing readable folders are not deleted by switching to off.

Each timestamp folder is a point-in-time copy. Later edits do not change older folders, so you can open any retained folder and inspect/compare/copy notes from that time directly. Visible folders contain only user files — no manifests, state JSON, hashes, or other internal files. The dot-prefixed `.snapvault/` directory is internal and is never displayed by SnapVault's backup lists/restore UI. On macOS/Linux dot-directories are hidden by default; Windows Explorer may still show dot-folders, but they are clearly separated and never mixed into the readable folders.

When retention expires a recovery point, its visible readable folder is removed too (and cleanup retries an interrupted removal). The hidden snapshot copies still follow the normal trash + grace/tombstone safety process. If publishing a readable folder fails or is interrupted, the partial new folder is removed, the already-committed checksummed recovery point stays valid, and the status card shows a separate warning. A later backup creates a new timestamp folder. Existing timestamp folder names are never overwritten.

Readable folders are a convenience layer. Restore still reconstructs from authoritative manifests/objects, so verification and history do not depend on the visible copies. If you prefer no duplicate Markdown bytes, choose `off` and use Restore/export when needed.

A backup run:

1. Scans the selected vault paths. For a full backup it reads and hashes every file. For an incremental it reuses an unchanged entry only when path, size, and millisecond mtime all match; otherwise it reads and hashes the file.
2. Uploads only missing objects. Objects are content-addressed and verified by size after write; OSS also validates `Content-MD5`.
3. Builds a complete manifest with file paths, hashes, sizes, mtimes, directory list, warnings, and upload-independent stats, plus a checksum over canonical JSON.
4. Commits the manifest **last**. An interrupted or failed run leaves at most unreferenced objects; it never creates a “successful” snapshot that points at missing uploads.
5. If readable backups are enabled, creates the new timestamp+type folder. `markdown`/`all` write the complete tree; `delta-markdown`/`delta-all` write the complete tree for a full snapshot, but only added/content-modified files for an incremental relative to its immediate predecessor. A failure removes the partial new folder and is reported separately; the checksummed recovery point is already valid.
6. Runs retention. A cleanup failure is shown as a warning but does not undo the successful recovery point.

The full/incremental choice affects how much work a run does, not how you restore. Every manifest is complete and can be selected directly. A **full** run re-reads every file and checks every unique referenced object; an **incremental** run trusts objects inherited from the previous manifest. A later full backup repairs missing or wrong-sized objects. Use **Verify recovery point** to download and hash every object now.

Restore:

1. Open **Restore from backup…** on a plan. SnapVault scans the target for backup sets, without needing the original device's local state.
2. Pick a series and a timestamp. Details show file count, total bytes, source device, scope, and changes relative to the previous recovery point.
3. Optionally enter vault-relative file/folder paths, one per line.
4. Enter a new destination folder outside the current vault. The plugin downloads to a staging directory beside it, verifies each object's size and SHA-256, then publishes the folder only after all selected files pass. A failed restore leaves the current vault untouched and removes its staging directory.
5. Open the restored folder as a separate vault in Obsidian.

Schedules:

- Saving/editing a plan never starts a backup. For fixed-interval mode, the first-run anchor and post-save grace are one full interval. For startup-check mode, grace is the startup delay. A save keeps the existing fixed-interval anchor unless the schedule changed; editing the schedule starts a new anchor.
- **Fixed interval mode:** full backups recur on a fixed grid `anchor + k × fullEvery` (first start/enable is the anchor). If the app was closed over several due slots, it runs one full for the current slot and then continues on the same grid. In hybrid mode, incrementals are due at `lastFullSuccessAt + k × incrementalEvery`; the next full slot wins when both are due. This is anchored to each full, not to the previous incremental completion time.
- **Startup check mode:** when the plugin loads, an enabled plan checks whether `now − lastFullSuccessAt ≥ fullEvery` (or no full exists). If due, it schedules one full `startupDelaySeconds` later, capped so it never precedes post-save grace. It cancels the pending check if the plan is paused. The check is not persisted as an overdue task across launches; each app/plugin start recomputes it. If another task is active, the startup full waits.
- Only one task runs at a time. Missed ticks do not pile up into a burst; a laptop waking after days gets one due run and then returns to its interval.
- Failures retry after approximately 1 min, 5 min, 15 min, then hourly. Repeated identical scheduled errors do not spam notifications. Expired session/auth errors require fixing settings.
- Timers run only while Obsidian is open. The status area shows the last successful point even when no run can happen.

Retention:

- Simple policy: `days` and `minPoints`. The newest `minPoints` recovery points are always kept; older-than-cutoff points are moved to trash only after a new backup succeeded.
- While a trashed or active manifest references an object, the object is protected. Once nothing references an object, a GC tombstone is written. It is deleted only on a later cleanup at least 7 days after the tombstone. A trashed manifest itself also waits 7 days from being copied before leaving trash.
- Deleting a plan removes local settings, runtime history, and its local secret. It **does not** delete remote backups. You can add a new plan pointing at the same target and use Restore to discover the old series.

## Troubleshooting: target has only `vs-*` folders and no `.md` files

If the destination only contains old `vs-<id>/objects`, `vs-<id>/snapshots`, or `mirror/latest` folders and no `YYYYMMDDHHmmssSSS_全量|增量/*.md` folders, check **which vault is actually open**:

1. Open Obsidian's vault switcher. Make sure the active vault is the real vault (for example `D:\Notes\MyObsidian`), not a backup copy such as `…\MyObsidian-backups\tmp`.
2. A backup copy may contain an old `.obsidian/plugins/snapvault*` bundle. If that copy is opened as a vault, Obsidian can run the old SnapVault copy and it may keep backing up into the same destination, producing legacy `vs-*` layout and old UI behaviour. Disable/remove that old plugin from the backup copy, remove the copy from the vault list, and do not leave it running.
3. Confirm the real vault's plugin folder contains 1.0.1 (`manifest.json` version and `main.js` with the 1.0.1 banner), preferably installed at `.obsidian/plugins/snapvault-backup/`. Reload Obsidian after replacing plugin files.
4. Because the internal layout moved to `.snapvault/<set>/` in 0.3, old `vs-*` folders are not migrated. Create/select a new empty destination folder (or clean an old test destination after confirming it is not needed), update the plan, save, then explicitly click **立即备份…** and run a full backup.
5. After success, the destination should show a `.snapvault/` internal folder plus a readable folder such as `20261219170623427_全量/` containing the original `.md` tree. If not, check the plan card for the separate readable-folder error and report the exact `main.js` banner/version and plan settings.

Saving a plan alone never starts that backup or opens a prompt. The new timestamp folder is created only after you explicitly confirm a manual run or the postponed automatic schedule becomes due.

## Privacy and network disclosure

- **Only network destination:** the OSS endpoint you configure, by default `https://<bucket>.oss-<region>.aliyuncs.com`, over HTTPS. Local targets make no network calls.
- **What leaves the device:** the selected vault files, their paths, hashes, sizes, mtimes, source device name (your OS hostname by default), backup-set metadata, and OSS request authentication. With the settings profile, safe `.obsidian` configuration and non-secret plugin code also leave the device. Third-party plugin data.json files and the excluded cache/workspace paths do not. If readable backup folders are enabled, each timestamp folder contains another copy of that recovery point's Markdown files (default) or selected files (`all`). This is the same selected data written to the same target, not a new destination or recipient.
- **No telemetry or author server.** No analytics, crash upload, usage stats, ads, remote code, or auto-updater are included. Obsidian itself updates community plugins.
- **Credentials:** the OSS AccessKey ID/Secret are kept in Obsidian `SecretStorage` per plan and per vault on desktop. They are not placed in `data.json`, snapshots, objects, or URLs. OSS authorization is in the `Authorization` header. SecretStorage has no delete API; SnapVault clears the value when you remove the plan or switch its target.
- **Local runtime state:** outside the vault, under `%APPDATA%\SnapVault\vaults\<hash>\state.json` on Windows, `~/Library/Application Support/SnapVault/vaults/<hash>/` on macOS, or `$XDG_STATE_HOME/snapvault/vaults/<hash>/` (default `~/.local/state/snapvault`) on Linux. It stores device identity, backup-set IDs, timestamps, error summaries, and counters — no OSS secret.

Read [PRIVACY.md](PRIVACY.md) for the full data-flow statement.

## Development

Node.js 20+ (developed with Node 24), npm.

```bash
npm ci
npm test          # Vitest: engines, targets, retention, failure injection, settings/state
npm run typecheck
npm run build     # tsc --noEmit + esbuild -> main.js
```

If your environment blocks npm lifecycle scripts (some sandboxes do), install with `npm ci --ignore-scripts`; esbuild ships its platform binary as an optional package and works without its postinstall in the tested Windows setup.

Release assets are the three files `main.js`, `manifest.json`, and `styles.css`. `main.js` is generated and ignored by git.

Source layout:

```text
src/core/       snapshot format, engine, source scanner, targets/repository, retention, restore, verification, schedule
src/targets/    StorageTarget, LocalTarget, OssTarget, OSS V1 signer
src/platform/   Obsidian SecretStorage wrapper, Obsidian requestUrl transport, local device state
src/ui/         settings tab, plan editor, restore dialog, confirm dialog
src/main.ts     Obsidian plugin lifecycle, serialized runner, notifications, commands
tests/          in-memory OSS transport, local integration tests, injected failures, retention timeline tests
```

## Tested behaviour today

The automated suite (54 tests at this commit) covers:

- Snapshot checksums, tamper detection, path traversal/duplicate/path-conflict rejection.
- Full → incremental with edits, additions, deletions, folder removal/rename and attachment move; empty directories; restore of latest and old recovery points.
- Scope filtering (secrets/caches excluded) and partial restore options.
- Corrupt/missing object detection, rejection of a bad restore, and repair during full backup.
- Injected manifest-commit and object-upload failures leaving the previous successful snapshot intact.
- Retention timeline across days: newest-minimum protection, shared-object protection, trash copies, tombstones, grace-period deletion, orphan cleanup, abort on corrupt manifest.
- Readable backup folders: compact `YYYYMMDDHHmmssSSS` + type names, complete original `.md` trees per recovery point for legacy modes, unchanged earlier folders, no internal files mixed into visible folders, collision refusal, verified object bytes, hidden `.snapvault` discovery, retention removal, and delta modes covering changed notes/attachments, added/deleted paths, zero-change empty deltas, and complete full folders.
- OSS Signature V1 canonical-string and independent HMAC vector, conditional writes, pagination, prefix/delimiter discovery, error mapping, credential non-disclosure.
- Scheduling rules for fixed-anchor intervals (minute/hour/day), startup-check catch-up, incremental grids counted from each full, the incremental ≤ full constraint, retry backoff, post-save grace, settings normalization/migration, and local state round-trip/corruption quarantine.
- Plugin runtime orchestration against a small Obsidian host double: first full, incremental, verification, partial restore, inside-vault restore refusal, state persistence, plan pause/edit/target-change/delete, preservation of target backups after plan deletion, and one-shot startup full firing during post-save grace.
- Chinese/English localization, English version of the important disclaimer, and language-preference persistence.
- Top-right progress percentage mapping across backup/verify/restore phases.
- Brand logo PNG dimensions/alpha-format and ribbon registration: the arrow/shield monochrome icon uses `currentColor`, is registered with `addIcon`, added with `addRibbonIcon`, and reused by the settings hero.
- Settings layout: CSS class isolation between the hero logo container and Obsidian's custom-icon SVG class; plan cards collapse by default, expand one at a time on click/Enter/Space, and keep details/actions inside the hidden body.
- Settings UI 1.0.1: neutral light hero and blue New-plan CTA checks; language picker no-wrap/compact label; `.snapvault-form-group.is-collapsed` hides the unselected local/OSS fields; optional sponsor card reads manifest fundingUrl only, uses a validated HTTPS external link with no embedded QR/payment DOM, and names are localized.
- Automated-review regression checks: no direct `.style.*` assignments in `src/`, no `document.createElement` in the overlay, settings headings use `Setting.setHeading`, no `!important` in styles, no redundant Obsidian word in the manifest description, and no deprecated public schedule inputs.
- Marketplace-compliance checks: manifest identity/version, single-line description ≤250 characters without prohibited wording, no donation QR/payment UI/bundled payment assets, exactly the configured public support URL in `fundingUrl` (and `.github/FUNDING.yml`), plus bilingual descriptions/keywords kept in README.

**Not yet verified in this environment:** a real Alibaba Cloud OSS bucket (no account/credentials were available) and an interactive Obsidian desktop session. The OSS wire format is exercised through an in-memory transport and official-documentation signature vectors, not live OSS. The Obsidian UI is type-checked against official API v1.16.0 and bundled, but not clicked through inside the app here. These are explicit release gates, not claims.

## License

[MIT](LICENSE). SnapVault is an independent project and is not affiliated with or endorsed by Obsidian or Alibaba Cloud.
