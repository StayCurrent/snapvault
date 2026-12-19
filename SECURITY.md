# Security

SnapVault handles valuable notes and cloud credentials. Please report suspected vulnerabilities privately rather than opening a public issue with exploit details, vault content, or credentials.

Until a dedicated security contact is published with the repository, use the hosting platform's private vulnerability-reporting feature for this repository.

## Security model in 0.6.1

- Desktop-only Obsidian plugin; no mobile support.
- No telemetry, no author server, no remote code, no auto-updater.
- OSS uses HTTPS with Signature V1, `Content-MD5`, and a per-plan key stored in Obsidian `SecretStorage`.
- Backups are not end-to-end encrypted. See [PRIVACY.md](PRIVACY.md).
- Manifests are checksummed over canonical JSON. Restore validates the manifest, rejects unsafe relative paths, stages outside the destination, and verifies every selected object's SHA-256 and size before publishing.
- Retention validates all active manifests before deletion, moves expired manifests to trash first, protects referenced objects, and deletes unreferenced objects only after a second grace period.

## Out of scope

- A compromised desktop, a malicious plugin with vault read access, or a compromised Obsidian installation.
- A cloud account or RAM credential that can read/delete the backup prefix. Use least privilege and provider-side versioning/lifecycle controls if you need protection from credential misuse.
- Lost SecretStorage keys or lost device state; backups remain on the target and can be discovered from a new device with target credentials.
- Availability while Obsidian is closed or offline.

## Hardening checklist before public release

See [docs/RELEASE-CHECKLIST.md](docs/RELEASE-CHECKLIST.md). In particular: live OSS verification, desktop UI smoke testing, independent review of the OSS signer, and dependency/license review are still required.
