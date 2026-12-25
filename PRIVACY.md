# SnapVault Privacy Statement

_Applies to SnapVault Backup 1.2.0. Last updated: 2026-12-25._

SnapVault is a local-first desktop plugin. The plugin authors do not operate a server and do not receive your vault, credentials, usage data, or crash reports.

## Data the plugin processes

To create a backup, SnapVault reads the files selected by your backup scope:

- With **Notes and attachments**, ordinary vault files and attachments, excluding hidden paths (`.obsidian`, `.trash`, `.git`, other dot-directories) and system junk files.
- With **Notes, attachments and safe Obsidian configuration**, additionally safe files under `.obsidian`, while skipping `workspace.json`, `workspace-mobile.json`, cache/log/tmp directories, plugin cache/tmp/node_modules, and every `.obsidian/plugins/<id>/data.json`.
- Regardless of scope, symlinks/junctions are skipped and listed as warnings.

Each backup manifest contains file paths relative to the vault, file sizes, integer-modification timestamps, SHA-256 content hashes, a directory list, warnings, a device ID, your device name (OS hostname by default), the backup-set ID, timestamps and backup statistics. The manifest checksum covers these fields.

## Where data goes

- **Local target:** files and manifests are written only under the folder you select. No network call is made for this target.
- **Alibaba Cloud OSS:** the selected files, manifests, object metadata and request authentication are sent over HTTPS only to the endpoint derived from your bucket and region or to the HTTPS endpoint you explicitly configured. The OSS account and Alibaba Cloud handle that copy under their terms. You choose bucket, region and prefix.
- **Readable backup folders:** when enabled, each successful snapshot is also published under the same target as a folder named `YYYYMMDDHHmmssSSS_全量/` or `_增量/` (compact local date/time with milliseconds + backup type), e.g. `20261219172820123_全量/`. The existing “complete Markdown”/“complete all files” modes publish a complete `.md` tree (or every selected file) for every recovery point. The 0.6.3 delta choices publish the complete tree for full backups but only added or content-modified files for incrementals relative to the immediately previous snapshot; deletions/renames remain in the hidden checksummed manifest. All copies go to the same target and are not a new destination or recipient. Internal metadata/objects live under `.snapvault/` and are not shown in SnapVault's backup lists.

## Progress display

While a backup/verification/restore task is running, SnapVault shows a local progress card fixed in the top-right of the Obsidian window with a percentage, phase, and current file position. It stays visible if you close the SnapVault settings tab. The card is part of the plugin UI and is removed when the plugin unloads. No progress data is sent anywhere.
- SnapVault has **no telemetry, analytics, ads, crash reporting, remote code loading, author server, or self-updater**.
- Obsidian's own software update and community-plugin delivery are not part of SnapVault and follow Obsidian's policies.

Backups in 1.1.2 are **not end-to-end encrypted**. The target stores note text, attachments, relative paths, device names and other manifest fields in readable form. Transport encryption and private bucket access control do not hide content from the cloud account or anyone who obtains its permissions. Use a local target if that is not acceptable.

## No payments or embedded advertising

SnapVault is free. Since version 0.6.1, the plugin has not included the earlier in-plugin WeChat Pay QR donation card or bundled image. It contains no payment flow, QR image, payment form, third-party ads, or account requirement. There is nothing to purchase and no payment information is read, uploaded, or stored.

Version 1.0.0 introduced the optional public support page through `manifest.json` (`fundingUrl`: `https://afdian.com/a/staycurrent`) and GitHub's `.github/FUNDING.yml`. The Obsidian community directory may display a funding link from that metadata. Since 1.0.1 the plugin's main settings page also renders a clearly labelled optional “Buy the author a coffee” card containing an ordinary external link back to the same manifest `fundingUrl`; it does not embed Afdian content. Clicking it opens Afdian in the browser; any payment is handled solely by Afdian and its payment providers under their terms. SnapVault does not embed a payment form, receive a payment callback, or know whether a user contributed.

## Credentials and local state

- OSS AccessKey ID, AccessKey Secret and optional STS token are stored as one opaque value in Obsidian's `SecretStorage`, keyed per plan and local vault. SnapVault does not put them in `data.json`, manifests, objects, URLs or log messages. The OSS client sends the AccessKey ID in the `Authorization` header and a derived signature; the Secret is not transmitted.
- Since 1.1.2, Export backup plans writes a local JSON file containing the selected plan names, destination configuration, backup scope, readable-folder mode, schedule and retention. **Credentials are excluded by default.** Only when the user explicitly enables the sensitive-credentials option does SnapVault read the selected OSS plans' stored AccessKey ID, AccessKey Secret and optional Security Token and write them as plain text into that JSON. A file exported with that option enabled must be protected like a password and deleted after import; SnapVault never uploads it or includes credentials in telemetry/logs. Export never includes backup contents, manifests, recovery history or local runtime state. You choose where your browser downloads the file; treat local filesystem paths and bucket/prefix names in it as private configuration.
- On backup/verify/restore, the plugin reads the configured OSS secret into memory for that operation.
- Because `SecretStorage` has no delete method in the current API, removing a plan or switching it to local writes an empty value for that secret ID.
- The runtime state file lives outside the vault (see README for per-OS locations). It contains device ID, device name, vault path, backup-set IDs, timestamps, error/status summaries and counters. It contains no OSS secret. When you uninstall the plugin, Obsidian may leave this state folder behind; you can delete the SnapVault folder under the stated OS location yourself.
- Backup targets and any copies you make are under your control. Deleting a plan does not delete previous backups.

## Permissions and access

- The plugin can read the current vault through desktop filesystem APIs and only writes to backup targets you configure.
- It does not access the clipboard, microphone, camera, shell, other vaults, or unrelated folders. A local target is restricted to the folder you choose; OSS is restricted by the RAM policy you grant.
- The plugin makes no network request to any host other than the configured OSS endpoint. The connection test creates, reads and removes one probe object under the configured prefix.

## Contact

This repository is the current project home. Report privacy questions through its issue tracker once the repository is published. Do not include vault contents or credentials in reports.
