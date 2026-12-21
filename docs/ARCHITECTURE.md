# Architecture

The implementation follows the confirmed 1.0 scope: desktop-only, backups only while Obsidian is running, local folder + Alibaba Cloud OSS, no Baidu adapter, no end-to-end encryption.

## Layers

- **Core (`src/core`)**: no Obsidian imports. Formats, hashing, source scanning, backup engine, repository, retention, restore, deep verification, due-mode schedule, settings validation.
- **Targets (`src/targets`)**: a small `StorageTarget` interface (test, put/get/head/putIfAbsent, list prefix, list directories, delete). `LocalTarget` uses Node fs with atomic temp-file writes. `OssTarget` uses a native signed REST client; its HTTP transport is injected.
- **Platform (`src/platform`)**: Obsidian `requestUrl` transport, Obsidian `SecretStorage` wrapper, per-vault runtime state outside the vault.
- **UI (`src/ui`)**: settings tab, plan editor, restore dialog, confirmation dialog. No backup logic lives in DOM code.
- **Plugin (`src/main.ts`)**: lifecycle, serialized task runner, scheduler, Notices, command palette entry, state transitions.

## Target layout and ownership

Keys below a target's configured root/prefix:

```text
20261219165803427_全量/                    # visible readable backup folder (default Markdown mode)
  Notes/Plan.md                            # original source bytes + original relative path
.snapvault/
  <backupSetId>/
    snapvault-set.json
    snapshots/<snapshot-id>.json
    objects/sha256/<first2>/<sha256>
    trash/snapshots/<snapshot-id>.json
    trash/gc/<sha256>.json
```

- A backup set ID is `vs-<24 random hex>` and is generated in **local device state**, not synced settings. Two devices using the same synced vault settings therefore get separate series; it is not a multi-writer shared history.
- All internal metadata/objects live below the dot-prefixed `.snapvault/` namespace. SnapVault's UI backup lists/restore never show that namespace; only timestamp-named visible folders are user-facing. The target root may contain unrelated user files, which SnapVault never lists or deletes.
- Snapshot IDs sort chronologically: compact UTC timestamp + `f`/`i` + random suffix. The engine bumps a snapshot time by 1 ms if two tiny backups would share a millisecond or if the clock moves backwards.
- Objects are immutable by convention and content addressed. A wrong-sized object is only overwritten during an explicitly requested full repair path. Manifests/markers use put-if-absent.

## Readable backup folders (0.3)

`objects/sha256/**` contains complete original file bytes; no Markdown chunking or rendering occurs. Each manifest records `backupFolderName = YYYYMMDDHHmmssSSS_全量|增量` in local time, built by `makeBackupFolderName(sealedAt, mode)`, for example `20261219172820123_全量`. `YYYYMMDD` is the compact year-month-day date matching the product example `20261219`; the snapshot ID still uses UTC for sorting. The engine bumps `sealedAt` by 1 ms when needed to keep snapshot IDs/folder names strictly increasing and unique inside a set. The same compact date convention is used by the default plan name (`知识库备份 20261219`), status date/time displays (`YYYYMMDD HH:mm:ss`), restore destination suffix (`YYYYMMDDHHmmss`) and verification notices.

`readableBackups` on a plan controls an optional visible folder published for every recovery point:

- `off`: no visible folder is generated for new snapshots.
- `markdown` (default for new plans): publish the complete `.md` source tree for that recovery point (case-insensitive extension match), paths relative to the vault root.
- `all`: publish every file in that recovery point's scope, including binary attachments.
- `delta-markdown` (0.6.3): full snapshots publish the complete `.md` tree; incremental snapshots publish only `.md` entries whose path was absent from the immediately previous manifest or whose hash/size changed. Renamed files therefore appear under their new path; deleted paths cannot be represented in a file tree.
- `delta-all` (0.6.3): same delta rules for every selected file including attachments. The existing `markdown`/`all` modes are unchanged and no existing plan is migrated automatically.

`materializeReadableBackup` runs after manifest commit and before retention:

1. Validate manifest checksum/ownership and `backupFolderName` format.
2. Refuse to overwrite: if any objects already exist below `<folderName>/`, throw TARGET_CONFLICT. The timestamp folder must be new.
3. Select files: for `markdown`/`all` every eligible file in the manifest; for delta modes a full manifest still includes every eligible file, while an incremental manifest must have `previousSnapshotId`, loads that checksummed predecessor via `repo.getSnapshot`, and keeps only paths not present there or with changed hash/size. For each selected file, download the verified immutable snapshot object via `repo.readObject(hash,size)` and write the exact bytes to `<folderName>/<original relative path>`. No manifest, state, index, marker or hash-named object is written inside the visible folder.
4. On failure/abort, `target.deletePrefix(<folderName>/)` removes only this newly-created folder. The checksummed snapshot remains committed; runtime records `lastReadableError` and shows a warning. It does not retry in place; the next successful backup creates a new timestamp folder.

In legacy `markdown`/`all` modes every folder is a complete point-in-time copy and later snapshots repeat all eligible bytes; `all` is particularly storage-heavy. In delta modes a full folder is complete and an incremental folder is a delta relative to its immediate predecessor; deletions/renames are represented only in the authoritative manifest chain. An unchanged delta incremental produces `folderCreated:false` and writes no directory/marker object. Runtime records `lastReadableEmpty=true` and the settings card reports that no new folder was needed instead of displaying a nonexistent path. Earlier timestamp folders remain unchanged. All visible folders are a convenience layer and are not read by authoritative Restore/Verify. Passing `readableBackups: "off"` does not remove existing folders. SnapVault never modifies unrelated target directories; visible folders from other plans/versions are left alone except those named in this set's expired manifests.

Retention removes a snapshot's readable folder when that snapshot expires (and also retries removal of readable folders named by trash manifests). Folder deletion is idempotent (`deletePrefix`). The internal manifest is copied to trash before active removal; objects remain protected by the existing trash/GC grace rules. Deleting a local plan leaves its visible readable folders and hidden snapshots in place, consistent with remote backups not being deleted.

## Manifest

`SnapshotManifest` (format `snapvault-snapshot`, version 1) contains:

- identity and lineage: id, backup set, mode, createdAt, required `backupFolderName` (local timestamp to milliseconds + `_全量`/`_增量`, validated against mode), optional previousSnapshotId;
- source: device ID/name, profile;
- contents: sorted file entries (`path`, SHA-256 `hash`, `size`, integer `mtimeMs`, `type: file`), sorted included directories, `totalBytes`, warnings;
- diff counters relative to the previous manifest: added/modified/deleted/unchanged;
- `checksum = SHA-256(stableStringify(manifest without checksum))`.

Validation checks the checksum, sizes, hash syntax, timestamps, ID/mode consistency, duplicate/conflicting paths, and safe vault-relative paths. A path may not contain `..`, be absolute, contain backslashes/NUL, or simultaneously be a file and directory.

Upload-independent statistics are returned in memory for UI state; they deliberately do not alter manifest identity.

## Backup transaction

1. `ensureSet` writes the set marker if absent.
2. Read the newest manifest. If none, an incremental request is promoted to full.
3. Scan the included files (metadata only). Hidden/excluded directories are pruned before descent. Symlinks and special files are skipped with warnings.
4. For each file:
   - incremental + matching previous path, size, integer mtime: copy the previous entry without reading;
   - otherwise read with stat-read-stat retries to get a stable copy, hash bytes;
   - full: for the first occurrence of each unique hash, call `ensureObject(repair=true)` (HEAD, upload if missing/wrong size, verify resulting size);
   - incremental: if hash is already referenced by the previous complete manifest or uploaded in this run, reuse; otherwise ensure the object.
5. Build the complete manifest with stats.
6. Put the checksummed manifest **last** using put-if-absent.
7. If `readableBackups` is not `off`, `materializeReadableBackup` publishes a new visible `<backupFolderName>/` folder for this snapshot. Publish failures/aborts are recorded separately and do not invalidate the committed recovery point.
8. The plugin updates last-success state and then applies retention. Cleanup errors are recorded separately and do not invalidate the recovery point.

Consequences:

- A crash or failure before step 6 never creates a success marker. Unreferenced objects are harmless and later collected after grace.
- Incremental trusts objects referenced by the previous manifest. Remote corruption that preserves object size is found by deep verification, and missing/wrong-sized objects are repaired by the next full.
- Every recovery point is a complete manifest. There is no ordered chain of incremental patches to replay.

## Retention safety

`selectExpiredSnapshots`: newest `minPoints` are always protected; otherwise snapshots older than `now - days` expire. Sorted by createdAt then id.

`applyRetention`:

1. Validate/load every active manifest. Any malformed/corrupt manifest aborts before mutation.
2. Purge trash manifests whose copy time (object listing lastModified/mtime) is at least `graceDays` old.
3. For each expired active manifest: copy it to `trash/snapshots/` using put-if-absent, verify any existing copy checksum, remove its visible readable folder idempotently, then delete the active manifest. Cleanup also retries removal of readable folders named in existing trash manifests.
4. Protected hashes are the union of kept active manifests, moved manifests and remaining trash manifests. This intentionally over-protects moved manifests during the first grace period.
5. For every orphan object: if no GC tombstone exists, write `{hash, markedAt}`; if the tombstone is at least `graceDays` old, delete the object then the tombstone. Delete stale tombstones whose objects disappeared.

There are two conservative delays: a manifest waits in trash for grace; after it leaves trash its formerly unique objects become unreferenced, are tombstoned, and wait another grace before physical deletion. Shared objects stay as long as any active or trashed manifest references them. With `graceDays=0`, deletion still requires a later cleanup pass because newly moved copies/objects become eligible only after their timestamp is observed by a subsequent pass.

## Restore transaction

1. Re-validate manifest shape/checksum and backup-set ownership.
2. Normalize optional selected paths; verify each selection exists. Include selected files, selected directories, their descendants, and required ancestor directories.
3. Validate paths, including Windows-invalid characters/reserved names when running on Windows.
4. Destination must be an absolute path outside the open vault (plugin-level check). Core requires it to be nonexistent or an existing empty non-symlink directory.
5. Create a sibling staging directory, materialize selected directories, download each selected file through the repository (missing/corrupt/wrong-size aborts), write with exclusive create, best-effort restore mtime.
6. Publish only after all downloads pass: rename staging to a new destination, or move entries into the previously empty destination with rollback of moved entries on failure.
7. Any failure removes staging. The live vault is never the destination.

This is recovery to a new location, not in-place merge. A user opens the restored folder as a separate vault and decides what to copy.

## Verification

- Manifest checksum validation happens on every manifest read.
- OSS Put includes `Content-MD5`; repository post-conditions check stored size.
- `verifySnapshotDeep` downloads each unique object in the selected manifest (or a hash sample), validates size and SHA-256, and reports missing/corrupt objects. The UI currently runs it over all objects.

## Scheduling and state

- **Schedule shape (v0.6):** `strategy` is `full-only` or `full-and-incremental`; both share `fullMode` (`interval` or `startup-catchup`), `fullEvery: {value, unit: minute|hour|day}`, and `startupDelaySeconds`. Hybrid additionally requires `incrementalEvery` of the same unit type. `validateTimeSpan` enforces positive integers up to 3650 days; validation rejects an incremental span larger than the full span. v0.5 fields (`dailyFull`, `incrementalMinutes`, `fullEveryDays`, `runFullOnStartup`) are migrated on load; raw legacy values are never kept in normalized plans.
- **Fixed interval mode:** runtime `scheduleAnchorAt` is the first start/enable anchor (set on new/changed schedule save, or on migration). `nextIntervalFullAt = anchor + (floor((lastFull−anchor)/fullEvery)+1) × fullEvery`; a slot is due when now reaches it. Missed slots coalesce to one full, and the grid does not drift to completion time. Saving/changing schedule also sets `firstBackupAfter = save + postSaveGraceMs(plan)` (full interval); manual backup ignores grace. `firstBackupAfter` clears on success. Runtime has `scheduleModelVersion=2`; legacy runtime gets one fresh grace/anchor at migration. Anchor is not reset by a name-only edit.
- **Startup-catchup mode:** at each plugin load `scheduleStartupFullBackups()` checks enabled plans. If `lastFullSuccessAt` is absent or `now−lastFull ≥ fullEvery`, it stores an in-memory one-shot `max(now + startupDelaySeconds×1000, firstBackupAfter)` in `startupFullDue`. If the interval has not elapsed it schedules nothing. `schedulerDelayMs()` wakes early for the earliest due startup timer; `runScheduledPass()` runs the pending full and deletes the entry. This mode is deliberately startup-driven only: `chooseDueMode` does not fire a new full while the app remains open. Pausing discards a pending entry; a restart recomputes from the latest successful full.
- **Hybrid incrementals:** `nextIncrementalDueAt = lastFullSuccessAt + (floor((lastSuccessAt−lastFull)/incrementalEvery)+1) × incrementalEvery`. This anchors the cadence to each successful full, not to previous incremental completion. No incremental is due before any full exists; when full and incremental are both due, `chooseDueMode` returns `full` first. `full-only` never returns incremental and manual backup is restricted to full.
- One active task globally. Normal scheduler tick every 15 s (shorter while a startup timer is near); it does not queue while busy.
- Backoff 1m, 5m, 15m, then 60m; successful backup resets counters/error/retry.
- Runtime state lives in OS-local app data, keyed by vault path, outside synced vault files. A corrupt state file is renamed `.unreadable-<time>` and fresh state is created; target backups are unaffected.
- Device name defaults to OS hostname. Device ID is random per local state.
- **Progress overlay:** `BackupProgressOverlay` lives in `src/ui/progress-overlay.ts`, appends a fixed top-right card to `document.body` (outside settings/modal DOM), and is updated directly on every `notifyUi` call. `taskProgressPercent` maps backup phases to monotonic ranges: preparing 2%, scanning/uploading 5–84% by processed/total, sealing 88%, readable publishing 90–97%, cleaning 98%, done 100%; verification/restore use processed/total×100. Closing the settings tab does not remove it. It shows 100% for ~1.5s after success then hides, hides immediately on failure/cancel, and is removed on plugin unload. It is purely local UI (no telemetry/network).
- **Brand logo and ribbon:** full-colour `assets/snapvault-logo.svg` + derived 512/1024 transparent PNGs are brand artwork for README/Community listing. `src/ui/logo.ts` holds the inner SVG of the monochrome upward-arrow-in-shield mark on the 100×100 viewBox. `onload` calls Obsidian `addIcon("snapvault-logo", …)` and `addRibbonIcon("snapvault-logo", localized title, callback)`; the callback opens Settings and selects the plugin id. `SettingsTab.renderHero` uses the same registered mark. Ribbon items are lifecycle-managed and users can reorder/hide them.
- **Icon/CSS isolation (0.6.8):** Obsidian adds a custom icon's id (`snapvault-logo`) as a class to the generated SVG. Hero container styling must therefore use a different class (`snapvault-brand-logo`); otherwise the ribbon glyph inherits the hero's tint, border, background and fixed size. The custom mark uses filled `currentColor` geometry only.
- **Plan card accordion (0.6.8):** `expandedPlanId` is the only open plan (null = all collapsed), reset when the settings tab hides. The clickable header has `role=button`, `tabindex=0`, `aria-expanded`/`aria-controls`, Enter/Space support and a Details/Collapse chevron. `.snapvault-plan-details` contains chips, runtime state, errors and footer buttons; CSS `display:none` collapses it and `.is-expanded` shows only that card. `setExpandedPlan` updates all plan card classes/ARIA/chevron without rebuilding the DOM, preserving scroll position and live-state references. Status badges stay visible while collapsed.
- **Funding metadata (1.0.0) and optional sponsor card (1.0.1):** manifest `fundingUrl`, `.github/FUNDING.yml` and package `funding` point to the author's public Afdian page `https://afdian.com/a/staycurrent`. `SettingsTab.renderSponsorCard` reads only the first valid HTTPS URL from manifest `fundingUrl`, renders a clearly labelled optional coffee card at the bottom of the main settings page, and links out with `target="_blank" rel="noopener noreferrer"`. There is no payment code, QR image, iframe, payment form, or payment-data handling. Obsidian/GitHub present the external link; Afdian handles payment under its terms. README/Privacy disclose the voluntary in-plugin sponsor link and that it unlocks no feature.
- **Plan transfer (1.1.0):** `src/core/plan-transfer.ts` owns the versioned JSON contract (current version 2; legacy v1 without secrets remains readable). `buildPlanExport/serializePlanExport` default to `includeSecrets:false` and never call the credential provider. Only explicit `includeSecrets:true` reads the selected OSS plans' stored AccessKey ID/Secret/optional Security Token through the UI's `getCredential` callback and writes them as optional plaintext `credentials`; local plans never receive that field. `ExportPlansModal` warns prominently, shows how many stored credentials are included, and defaults the checkbox off. `ImportPlansModal` overlays checkboxes on every previewed plan (all initially selected) so only the chosen subset is passed to `SnapVaultPlugin.importPlanConfigurations(selectedPlans, credentialsByPlanId)`. Parsing validates the entire file/credential shape/target kind before any change, assigns fresh IDs, and always sets `enabled:false`. The plugin stores mapped credentials in Obsidian SecretStorage only for selected OSS plans, never in `data.json`; OSS plans without included credentials must still be edited before `setPlanEnabled` allows enabling. The toolbar Import control is a label with a native file input overlaid across its whole area; Electron requires the real input gesture, so there is no programmatic click on a hidden input. Config transfer is not snapshot/history migration.
- **Retention visibility and explicit purge (1.1.0):** `CleanupResult` reports pending trash snapshots, pending GC objects/bytes and purged trash manifests; runtime preserves the pending counts for `cleanupLine`. Scheduled/normal cleanup keeps both 7-day graces. Only the confirmed `purgeExpiredNow` calls `applyRetention(..., { purgeAll: true })`, which still selects expiry via retention/minimum count and builds the protected-hash set from retained manifests and shared objects, but skips both waits and deletes unique expired objects. OSS inherits the same repository/retention flow; storage-level versioning/WORM remains outside SnapVault's control.
- **Interface language:** `src/i18n.ts` owns a module-level `zh|en` language, an inline `tr(zh,en)` helper for dynamic text, and an English dictionary for static literals. Static render boundaries (`settings-tab.display/refreshLive`, modal `onOpen`, confirm modal) call `localizeDom()`; language changes re-render the settings page and persist `SnapVaultSettings.language` in `data.json`. The disclaimer, plan editor, backup/restore dialogs, progress overlay, and major notices have English counterparts. Date formatting remains compact numeric `YYYYMMDD HH:mm:ss` in both languages. Core validation errors may still originate as Chinese messages; their visible prefixes and controls are localized.

## OSS REST adapter

- Virtual-hosted HTTPS endpoint derived from bucket + region, or a custom HTTPS endpoint origin.
- Signature V1 (HMAC-SHA1) as documented by Alibaba Cloud; `Content-MD5`, Content-Type, Date, and sorted `x-oss-*` headers are signed. Canonical resource uses the decoded bucket/key. Ordinary ListObjectsV2 query parameters are not subresources and are not included.
- Supports ListObjectsV2 pagination with continuation tokens, prefix and delimiter (`listDirs` for backup-set discovery), PUT/GET/HEAD/DELETE, conditional put via `x-oss-forbid-overwrite`.
- Error XML is mapped to actionable SnapVault error codes (auth, signature, forbidden, bucket missing, rate limit, server, precondition, etc.).
- Only Obsidian `requestUrl` is used in production; the transport is injected so tests exercise the adapter without network access or real credentials.

Open items for real-world verification: Signature V4 migration (Alibaba recommends V4 though V1 remains supported), multipart uploads for large objects and avoiding whole-file memory copies, live region/endpoint matrix, and provider-side bucket policy checks.
