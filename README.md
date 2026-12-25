<p align="center">
  <img src="https://raw.githubusercontent.com/StayCurrent/snapvault-backup/main/assets/snapvault-logo.png" width="112" alt="SnapVault logo">
</p>

<h1 align="center">SnapVault Backup</h1>

<p align="center"><strong>为你的 Obsidian 知识库，留住每一个可恢复的时间点。</strong><br>
Keep every recoverable point in time for your Obsidian vault.</p>

<p align="center">定时备份 · 版本快照 · 校验恢复 · 导入导出 · 本地目录 / 阿里云 OSS<br>
Scheduled backups · Versioned snapshots · Verified restore · Plan import &amp; export · Local folders / Alibaba Cloud OSS</p>

## 产品介绍 / Introduction

### 🇨🇳 中文

一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。备份目标支持本地目录、阿里云 OSS 等远程存储，同时支持自动清理过期备份，守护你的笔记文件，降低文件丢失风险。适合希望保存多个历史版本、定期校验备份并能在需要时找回旧笔记的用户；支持本地目录与远程OSS目录存储，不是同步工具。

备份计划可以安全地导入和导出：导出时可选择全部或部分计划，**敏感 OSS 凭据默认不包含**；只有用户主动勾选后，才会把所选 OSS 计划的 AccessKey、Secret 与 Security Token（如有）以明文附在导出文件中。导入时可预览并勾选只导入其中一部分计划，所有新计划默认暂停、不覆盖现有计划。**备份进行中可随时终止并回滚本次新增数据**；若手动终止、失败或 Obsidian 中途退出，主界面会明确提示上次备份不完整并建议尽快重新备份。主界面还展示保留清理的待回收恢复点、待 GC 对象及占用空间，“立即清理已过期备份”确认前会显示可清理与受保护恢复点数量。

除阿里云 OSS 原生接口外，也可选择 **S3 兼容对象存储（Beta）**；本地目标可填系统已挂载的 NAS（含 Windows UNC 共享路径）。S3 Beta 请先在非关键测试 Bucket 验证。

### 🇬🇧 English

A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules. You can back up your vault to local folders, remote storage such as Alibaba Cloud OSS, and set automatic cleanup for outdated backups to protect your notes from data loss. SnapVault keeps multiple historical versions, verifies backups, and makes restore a first-class feature. It is not a sync tool.

Backup plans can be imported and exported safely. Export all plans or choose a subset; **sensitive OSS credentials are excluded by default**. Only after you explicitly opt in are the selected OSS plans’ AccessKey ID, AccessKey Secret and Security Token (if any) included as plain text. Import shows a preview with checkboxes so you can import only the plans you choose. New plans start paused and never overwrite existing plans. **An in-progress backup can be stopped and the data created by that attempt rolled back.** If you stop it, an attempt fails, or Obsidian exits mid-backup, the main page clearly warns that the last backup is incomplete and recommends running another backup soon. The main page also shows pending trash recovery points and GC objects with the space they occupy; **Clean up expired backups now** previews how many recovery points are eligible and how many are protected.

Besides the native Alibaba Cloud OSS API, target type also offers **S3-compatible object storage (Beta)**. Local targets accept OS-mounted NAS paths, including Windows UNC shares. Test the S3 Beta on a non-critical bucket first.

**Free and open source.** Every backup, verification, restore, and retention feature is available without payment. If SnapVault helps you, you may optionally [buy the author a coffee on Afdian](https://afdian.com/a/staycurrent); support never unlocks features.

## 界面预览 / Screenshots

<p align="center">
  <img src="https://raw.githubusercontent.com/StayCurrent/snapvault-backup/main/assets/screenshots/settings-overview.png" width="820" alt="SnapVault 中文主界面：导入、导出与新建备份计划按钮">
</p>

<p align="center"><sub><strong>🇨🇳 中文界面</strong>：备份计划位于最醒目的位置，提供导入、导出与新建备份计划按钮。<br>
<strong>Chinese interface:</strong> backup plans are the primary workspace, with Import, Export and New backup plan actions.</sub></p>

<p align="center">
  <img src="https://raw.githubusercontent.com/StayCurrent/snapvault-backup/main/assets/screenshots/settings-overview-en.png" width="820" alt="SnapVault English interface: Import, Export and New backup plan actions">
</p>

<p align="center"><sub><strong>🇬🇧 English interface:</strong> the language switch, backup-plan workspace and new Import / Export actions stay on one line.<br>
<strong>英文界面：</strong>语言切换、备份计划工作区与新的“导入 / 导出”按钮保持清晰的一行排版。</sub></p>

> 主页中英文图按 SnapVault 当前实际样式与界面文案渲染，图中路径为演示值。 / Both homepage images are rendered previews using SnapVault’s current stylesheet and interface copy; paths shown are demo values.

## 详细说明 / Detailed Guide

<p align="center"><strong>🌐 以下详细内容提供两个独立语言版本，请选择要阅读的版本：</strong><br>
<strong>Choose your language below — the detailed guide is available in two separate versions.</strong></p>

<p align="center">
  <a href="#chinese-version"><kbd>🇨🇳 中文版</kbd></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#english-version"><kbd>🇬🇧 English Version</kbd></a>
</p>

<p align="center"><sub>中文版默认展开；点击 <strong>English Version</strong> 即可展开英文版，也可随时折叠任一版本。<br>Chinese is open by default; click <strong>English Version</strong> to reveal the English guide. Either version can be collapsed.</sub></p>

<a id="chinese-version"></a>

<details open>
<summary><strong>🇨🇳 中文版 — 核心功能、快速开始与使用说明（点击折叠或展开）</strong></summary>

### 核心功能

- **全量与增量恢复点**：首次备份为全量；之后可选择仅全量，或“全量 + 定时增量”。每个恢复点都有完整清单，恢复时不必按增量顺序逐个重放。
- **灵活定时**：支持固定间隔、每次启动时检查是否到期，以及从最近一次成功全量起计算增量周期；间隔可按分钟、小时或天设置。
- **本地 / NAS / 云厂商对象存储**：可备份到本地文件夹、外接盘、系统已挂载的 NAS（SMB/NFS，Windows 可用 `\\服务器\共享名\文件夹`），也可选择阿里云 OSS 原生接口或 **S3 兼容对象存储（Beta）**。NAS 凭据与重连由操作系统或 NAS 客户端管理，插件不保存 SMB 密码；S3 Beta 使用 AWS Signature V4，请先在非关键测试 Bucket 验证。
- **导入 / 导出备份计划**：主界面提供“导入”“导出”按钮。导出时可全选或勾选部分计划，生成版本化 JSON；默认不包含任何敏感凭据，也可主动选择附带所选 OSS 计划的 AccessKey ID、AccessKey Secret 与 Security Token（如有，明文）。导出不包含备份内容、恢复历史或本机运行状态。导入先整体校验并预览，可全选、全不选或逐个勾选，只导入其中一部分；每个所选计划使用新 ID、保持暂停且不覆盖现有计划，也不会自动开始备份。
- **备份可终止、可回滚**：进度浮窗与主界面都提供“终止本次备份”。准备、扫描、上传阶段点击后不再继续后续工作，等待当前网络请求结束/超时，随后仅删除本次新产生且未被历史恢复点或回收区引用的对象、清理本次可读残留；成功的恢复点、共享对象和历史数据不受影响。到达恢复点提交阶段后不再允许终止。
- **上次备份不完整警告**：进行中的备份有持久化标记。手动终止、失败或 Obsidian 中途退出后，下次打开会弹出提示，主界面显示红色警告并列出受影响计划和原因，提示尽快重新备份；成功提交新恢复点后自动清除。由于恢复点清单最后提交，未完成的上传不会出现在恢复列表中。
- **透明的保留清理**：到期先从恢复列表和可读文件夹移除；隐藏的唯一数据默认经过 7 天回收宽限和 7 天 GC 宽限，之后由成功备份触发删除。主界面显示待回收恢复点、待 GC 对象与占用空间。“立即清理已过期备份”确认前会读取当前恢复点，显示可清理的过期数量与受保留策略保护的数量；经二次确认后仅立即永久删除已过期且不受最少保留数保护的数据，共享对象不会删除。云对象存储的版本控制/对象锁仍按其自身规则生效。
- **可读的原始备份文件夹**：默认额外保存 Markdown 原文，可直接打开某个时间点的文件夹阅读；也可选择完整所有文件，或“仅新增/变化的 Markdown / 文件”，减少增量副本占用。
- **校验与安全恢复**：内容按 SHA-256 去重并验证；可深度验证恢复点，再把全部或选定路径恢复到**当前知识库之外的新文件夹**，不会覆盖正在使用的笔记。
- **省资源的增量存储**：未变化的文件不在 OSS 重复上传；全量备份会重新校验文件并修复缺失或损坏的对象。
- **安全与隐私**：无遥测、无广告、无作者控制的服务器，也不需要账号。OSS 凭据保存在本机 Obsidian SecretStorage，不写入插件 `data.json`、知识库或备份清单。导出默认不读取、不包含这些凭据；只有你主动开启敏感凭据选项并确认导出时，所选 OSS 计划的凭据才会以明文写入该 JSON。包含凭据的导出文件应妥善保管并在导入后删除。导入时只有你勾选并确认的 OSS 计划才会把文件中携带的凭据保存到本机 SecretStorage。
- **中文 / English 界面**：可在设置页切换界面语言，包含英文主界面、英文计划编辑器与英文进度提示。
- **完全免费**：所有备份、验证、恢复与清理功能都不需要付费，没有付费档位或功能门槛。

### 快速开始

1. 在 Obsidian 的 **设置 → 第三方插件 → 社区插件市场**搜索 **SnapVault** 并安装；也可以从 GitHub Releases 下载 `main.js`、`manifest.json`、`styles.css`，放入知识库的 `.obsidian/plugins/snapvault-backup/` 后启用。
2. 打开 SnapVault 设置，点击 **新建备份计划**，选择本地文件夹或阿里云 OSS，填写目标配置并保存。也可以点击 **导入** 读取此前导出的计划文件；在预览中只勾选需要的一个或多个计划，确认导入后再检查并启用。
3. 点击计划卡片上的 **立即备份…**，选择全量或增量并确认。首次备份总是全量。完成后可运行 **验证恢复点**，再尝试恢复到新文件夹。

需要 **Obsidian 桌面版 1.11.4 或更新版本**（Windows / macOS / Linux）。保存、编辑或导入计划都不会自动立即备份，也不会弹出备份确认框；自动任务仅在 Obsidian 打开时运行。

### 使用前请了解

- **导出不是备份，也不是迁移历史**：导出文件只保存计划配置，不包含笔记、恢复点或备份历史；默认不包含 OSS 凭据。若主动开启敏感凭据选项，文件会含明文访问令牌，请像密码一样保管并在导入后删除。恢复点仍保存在你配置的本地目录或 OSS 中。
- **包含凭据的导入文件需特别小心**：界面会标记“含凭据”并给出风险提示。只有被勾选并确认导入的 OSS 计划会把凭据保存到本机 Obsidian SecretStorage；未选中的计划和凭据不会导入。所有导入计划均为暂停状态。不包含凭据的文件，其 OSS 计划仍需在“编辑”中手动填写凭据后才能启用。
- **备份不是同步**：不会双向同步、合并冲突或写回当前知识库。恢复目标是独立的新文件夹，可再用 Obsidian 打开检查。
- **不是端到端加密**：备份内容可由目标账户读取，请使用私有 OSS Bucket 和最小权限 RAM 凭据，或选择可信的本地目标。
- **保留清理是延迟释放**：到期不会立即释放全部磁盘空间；如果你需要提前删除已过期版本，请阅读确认对话框并使用“立即清理已过期备份”。该操作不会清空全部备份，只删除已过期且不受最少保留保护的数据。对象存储开启版本控制时，旧对象版本仍按其规则保留。
- **保留自己的备份习惯**：请定期验证恢复并保留独立副本，不要只依赖任何单一插件保护唯一一份重要笔记。
- **大附件限制**：当前每个文件单独整体读取和上传，超大附件可能受内存或 OSS 单对象限制；适合以笔记和一般附件为主的知识库。

### 赞助与支持

SnapVault 由 **StayCurrent** 独立开发，采用 MIT 开源协议。如果它帮到了你，可以自愿到 [爱发电 · 请 SnapVault 作者喝一杯咖啡](https://afdian.com/a/staycurrent) 表示鼓励。**赞助完全自愿，不会解锁功能、不是购买服务，也不影响任何功能的使用。** 主界面底部会显示可选赞助卡片，只打开该公开页面，不经过插件付款。

### 更多文档

- [中文使用指南](docs/使用指南.md)：安装、备份计划、OSS 配置、恢复与常见问题
- [隐私说明](PRIVACY.md) · [安全说明](SECURITY.md) · [OSS 最小权限策略模板](docs/OSS-RAM-POLICY.md)
- [更新日志](CHANGELOG.md) · [架构说明](docs/ARCHITECTURE.md) · [上架指引](docs/上架Obsidian社区插件指南.md) · [赞助与 Funding 配置](docs/赞助与Funding链接指南.md)

[MIT](LICENSE) © StayCurrent

SnapVault 是独立项目，与 Obsidian 官方及阿里云不存在隶属、合作或背书关系。Obsidian 是其权利人的商标。

</details>

<a id="english-version"></a>

<details>
<summary><strong>🇬🇧 English Version — Core Features, Quick Start &amp; Usage Notes (click to expand)</strong></summary>

### Core features

- **Full and incremental recovery points.** The first backup is a full backup. After that, choose Full only or Full + scheduled incremental. Every recovery point contains a complete manifest and can be restored directly without replaying earlier incrementals in order.
- **Flexible schedules.** Use a fixed interval, a startup check that runs when the chosen interval has elapsed, or incremental intervals measured from the latest successful full. Intervals support minutes, hours, or days.
- **Local folders, mounted NAS, or cloud object storage.** Back up to a local folder, external drive, or an OS-mounted NAS (SMB/NFS; Windows UNC such as `\\server\share\folder` is accepted), or choose the native Alibaba Cloud OSS API or **S3-compatible object storage (Beta)**. The OS or NAS client manages NAS credentials and reconnects; SnapVault never stores SMB passwords. The S3 Beta uses AWS Signature V4—test a non-critical bucket first.
- **Import and export backup plans.** Use Import and Export beside New backup plan. Export all plans or select a subset as a versioned JSON file. Sensitive credentials are excluded by default. You may explicitly opt in to include the selected OSS plans’ AccessKey ID, AccessKey Secret and Security Token (if any) as plain text. Backup contents, recovery history and local runtime state are never included. Import validates the whole file, previews detected plans, and lets you check only the plans you want—or clear all / select all. Only selected plans are added, with fresh IDs, paused and without overwriting existing plans. Nothing starts automatically.
- **Stop and roll back an in-progress backup.** Both the progress overlay and the plan card offer Stop backup during preparing, scanning and uploading. Further work stops; after the current network request returns or times out, SnapVault deletes only objects newly created by this attempt and not referenced by active or trashed recovery points, plus any readable-folder residue from this attempt. Successful recovery points, shared objects and historical data are untouched. Cancellation is disabled once the recovery-point commit begins.
- **Last backup incomplete warning.** A persisted marker follows an in-progress attempt. If you stop it, it fails, or Obsidian exits mid-backup, the next launch shows a notice and the main page displays a red warning naming the affected plan and reason and recommending another backup soon. A successful commit clears it. Because the manifest commits last, an unfinished upload never appears in the recovery list.
- **Transparent retention cleanup.** Expired points first leave the recovery list and readable folders. Unique hidden data then waits through a 7-day trash grace period and a 7-day GC grace period by default, and later successful backups advance deletion. The main page shows pending trash recovery points, pending GC objects, the space they occupy, and the last cleanup time. **Clean up expired backups now** reads current recovery points and previews how many are expired/eligible and how many are protected by retention. After explicit danger confirmation it immediately deletes only expired data not protected by the minimum-retained count; shared objects remain. Cloud object-storage versioning or object locks still apply under the provider's rules.
- **Readable backup folders.** Save the original Markdown alongside checksummed snapshots so you can open a point-in-time folder directly. Choose complete files only, or changed-only Markdown/files modes to reduce incremental copies.
- **Verification and safe restore.** Content is deduplicated by SHA-256 and verified. Deep-verify a recovery point, then restore everything or selected paths into a new folder outside the live vault. SnapVault never overwrites notes currently in use.
- **Efficient incremental storage.** Unchanged files are not uploaded to OSS again. A full backup rechecks content and repairs missing or wrong-sized objects.
- **Security and privacy.** No telemetry, ads, author-operated servers, or account required. OSS credentials stay in local Obsidian SecretStorage and are never written to plugin data.json, the vault, or manifests. Exports exclude credentials by default and do not read the credential store in that mode. Only when you explicitly enable the sensitive-credentials option are the selected OSS plans’ credentials written as plain text to that JSON; treat the file like a password and delete it after import. On import, only OSS plans you check and confirm receive the included credentials in local SecretStorage.
- **Chinese / English interface.** Switch language in settings. The interface, plan editor, dialogs, disclaimer, and progress notifications all have English versions.
- **Completely free.** Every backup, verification, restore, and cleanup feature is available without payment. There are no paid tiers or feature gates.

### Quick start

1. In Obsidian, open Settings → Community plugins → Community plugins marketplace, search for SnapVault, and install it. Alternatively, download main.js, manifest.json, and styles.css from GitHub Releases and place them in `.obsidian/plugins/snapvault-backup/` inside your vault.
2. Open SnapVault settings and select New backup plan. Choose a local folder or Alibaba Cloud OSS, fill in the destination settings, and save. You can also select Import to load a previously exported plan file, check only the plan or plans you want in the preview, confirm the import, then review and enable them.
3. Select Back up now… on the plan card, choose Full or Incremental, and confirm. The first backup is always full. After it completes, run Verify recovery point and try restoring into a new folder.

Requires **Obsidian desktop 1.11.4 or newer** on Windows, macOS, or Linux. Saving, editing, or importing a plan never starts a backup immediately and never opens a backup confirmation dialog. Automatic backups run only while Obsidian is open.

### Before you start

- **Export is not a backup and does not migrate history.** The export file stores plan configuration only—no notes, recovery points, or backup history, and no OSS credentials by default. If you explicitly opt in to sensitive credentials, the file contains plain-text access tokens; store it securely and delete it after import. Recovery points remain in the local folder or OSS destination you configured.
- **Handle imports that contain credentials with care.** The preview labels such OSS rows “Credentials included” and shows a risk warning. Only checked OSS plans that you confirm will have their included credentials stored in local Obsidian SecretStorage; unselected plans and their credentials are not imported. Every imported plan starts paused. OSS plans from a file without credentials still require you to enter them through Edit before enabling.
- **Backup is not sync.** SnapVault does not perform two-way sync, merge conflicts, or write changes back to your live vault. Restores go to a separate new folder that you can open in Obsidian for inspection.
- **Not end-to-end encrypted.** Backup content can be read by anyone with access to the destination account. Use a private OSS bucket with least-privilege RAM credentials, or a trusted local destination.
- **Retention frees space gradually.** Expiry does not immediately release all disk space. Read the confirmation dialog and use Clean up expired backups now if you need to remove expired versions early. It never wipes all backups—only expired data not protected by the minimum-retained count. With object-storage versioning enabled, older object versions remain subject to the provider's rules.
- **Keep your own backup habits.** Verify restores regularly and retain independent copies. Do not rely on any single plugin as the only protection for important notes.
- **Large-attachment limits.** Each file is currently read and uploaded as a whole. Very large attachments may hit memory or OSS single-object limits. SnapVault is best suited to vaults dominated by notes and ordinary attachments.

### Support and license

SnapVault is independently developed by **StayCurrent** under the MIT License. If it helps you, you may optionally [buy the author a coffee on Afdian](https://afdian.com/a/staycurrent). **Support is entirely voluntary, unlocks no features, and is not a purchase of services.** It never affects any plugin functionality. The optional card at the bottom of settings only opens that public page; payments do not pass through the plugin.

### More documentation

- [User guide (Chinese)](docs/使用指南.md)
- [Privacy policy](PRIVACY.md) · [Security](SECURITY.md) · [OSS least-privilege RAM policy template](docs/OSS-RAM-POLICY.md)
- [Changelog](CHANGELOG.md) · [Architecture](docs/ARCHITECTURE.md) · [Funding setup guide (Chinese)](docs/赞助与Funding链接指南.md)

<p align="center"><img src="https://raw.githubusercontent.com/StayCurrent/snapvault-backup/main/assets/snapvault-logo.png" width="88" alt="SnapVault logo"></p>

[MIT](LICENSE) © StayCurrent

SnapVault is an independent project and is not affiliated with, endorsed by, or partnered with Obsidian or Alibaba Cloud. Obsidian is a trademark of its respective owner.

</details>
