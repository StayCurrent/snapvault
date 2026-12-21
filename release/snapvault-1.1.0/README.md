<p align="center">
  <img src="assets/snapvault-logo.png" width="112" alt="SnapVault logo">
</p>

<h1 align="center">SnapVault</h1>

<p align="center"><strong>为你的 Obsidian 知识库，留住每一个可恢复的时间点。</strong><br>
定时备份 · 版本快照 · 校验恢复 · 本地目录 / 阿里云 OSS</p>

## 中文介绍

一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。备份目标支持本地目录、阿里云 OSS 等远程存储，同时支持自动清理过期备份，守护你的笔记文件，降低文件丢失风险。适合希望保存多个历史版本、定期校验备份并能在需要时找回旧笔记的用户；支持本地目录与远程OSS目录存储，不是同步工具。

**1.1.0 新增：** 备份计划现在可以**导入 / 导出**。导出时可全选或只勾选部分计划，默认不包含任何 OSS 凭据；只有用户主动勾选敏感凭据选项后，所选 OSS 计划的 AccessKey ID、AccessKey Secret 与 Security Token（如有）才会以明文写入导出文件。导入时可预览并勾选只导入其中一部分，所有新计划均保持暂停且不覆盖现有计划；若文件包含凭据，只有确认导入的 OSS 计划才会把凭据写入本机 Obsidian SecretStorage，否则仍需手动填写。同时主界面会显示保留清理的待回收恢复点、待 GC 对象及占用空间，并提供需要二次确认的“立即彻底清理”。

A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules. You can back up your vault to local folders, remote storage such as Alibaba Cloud OSS, and set automatic cleanup for outdated backups to protect your notes from data loss.

**New in 1.1.0:** Backup plans can now be **imported and exported**. Export all plans or select a subset. By default the file contains no OSS credentials; only when you explicitly enable the sensitive-credentials option are the selected OSS plans’ AccessKey ID, AccessKey Secret and Security Token (if any) written to the JSON as plain text. On import you can review the file and check only the plans you want. Every new plan starts paused, never overwrites an existing plan, and only selected OSS plans with included credentials have those credentials stored in local Obsidian SecretStorage. The main settings page also shows recovery points and objects waiting through the two retention grace periods, with the space they still occupy, and offers an explicit confirmed **Purge expired now** action for both local folders and OSS.

**Free and open source.** Every backup, verification, restore, and retention feature is available without payment. If SnapVault helps you, you may optionally [buy the author a coffee on Afdian](https://afdian.com/a/staycurrent); support never unlocks features.

## 主要介绍截图 / Main screenshots

<p align="center">
  <img src="assets/screenshots/settings-overview.png" width="820" alt="SnapVault 1.1.0 中文主界面：导入、导出与新建备份计划按钮">
</p>

<p align="center"><sub><strong>中文主界面</strong>：备份计划位于最醒目的位置；新增“导入”“导出”与蓝色“新建备份计划”按钮。</sub></p>

<p align="center">
  <img src="assets/screenshots/settings-overview-en.png" width="820" alt="SnapVault 1.1.0 English interface: Import, Export and New backup plan actions">
</p>

<p align="center"><sub><strong>English interface</strong>: the language switch, backup-plan workspace and new Import / Export actions on one line.</sub></p>

## 更多截图

<p align="center">
  <img src="assets/screenshots/plan-editor-local.png" width="820" alt="SnapVault backup plan editor: local target shows only local configuration">
</p>

<p align="center"><sub><strong>添加备份计划</strong>：本地目标只显示本地文件夹配置；切换到 OSS 才显示对应字段。保留策略提示会说明两阶段宽限与手动清理选项。</sub></p>

<p align="center">
  <img src="assets/screenshots/sponsor-and-info.png" width="820" alt="SnapVault settings: voluntary support card and information sections">
</p>

<p align="center"><sub><strong>自愿赞助与说明</strong>：赞助入口只打开公开支持页，不解锁任何功能，也不经过插件付款。</sub></p>

> 主页中英文图为按 SnapVault 1.1.0 实际样式与界面文案渲染的预览，图中路径为演示值；计划编辑器和下方说明区域来自 Obsidian 1.16.1 实机界面。

## 核心功能

- **全量与增量恢复点**：首次备份为全量；之后可选择仅全量，或“全量 + 定时增量”。每个恢复点都有完整清单，恢复时不必按增量顺序逐个重放。
- **灵活定时**：支持固定间隔、每次启动时检查是否到期，以及从最近一次成功全量起计算增量周期；间隔可按分钟、小时或天设置。
- **本地或阿里云 OSS 双目标**：可备份到外接盘、NAS 挂载目录，或你自己的私有 OSS Bucket。每个计划绑定一个目标，可分别建立本地与云端计划。
- **导入 / 导出备份计划（1.1.0）**：主界面“导入”“导出”按钮。导出时可全选或勾选部分计划，**默认不包含敏感信息**；可主动开启“同时导出 OSS 访问凭据”，明文附带所选 OSS 计划的 AccessKey ID、AccessKey Secret 和 Security Token（如有），请仅在安全迁移时使用。导出文件从不包含备份内容、恢复历史或本机运行状态。导入可预览并勾选要导入的计划，只有选中的计划会作为新计划暂停加入，不覆盖现有计划，也不自动开始备份；选择器也支持只导入一个。
- **透明保留与手动彻底清理（1.1.0）**：到期先从恢复列表和可读文件夹移除；隐藏的唯一数据默认经过 7 天回收宽限和 7 天 GC 宽限，之后由成功备份触发删除。主界面显示待回收恢复点、待 GC 对象与占用空间。“立即彻底清理”经明确二次确认后，会立即永久删除已过期且不受最少保留数保护的数据；仍被保留恢复点引用的共享对象不会删除。本地与 OSS 使用同一规则。
- **可读的原始备份文件夹**：默认额外保存 Markdown 原文，可直接打开某个时间点的文件夹阅读；也可选择完整所有文件，或“仅新增/变化的 Markdown / 文件”，减少增量副本占用。
- **校验与安全恢复**：内容按 SHA-256 去重并验证；可深度验证恢复点，再把全部或选定路径恢复到**当前知识库之外的新文件夹**，不会覆盖正在使用的笔记。
- **省资源的增量存储**：未变化的文件不会在 OSS 重复上传；全量备份会重新校验文件并修复缺失或损坏的对象。
- **安全与隐私**：无遥测、无广告、无作者控制的服务器，也不需要账号。OSS 凭据保存在本机 Obsidian SecretStorage，不写入插件 `data.json`、知识库或备份清单，默认也不会出现在导出文件中。只有你主动开启敏感凭据选项并确认导出时，才会把所选 OSS 计划的凭据以明文写入该 JSON；该文件需要像密码一样妥善保管，并在导入后删除。
- **中文 / English 界面**：支持在设置页切换界面语言，包含英文主界面、英文计划编辑器与英文进度提示。
- **完全免费**：所有备份、验证、恢复与清理功能都不需要付费，没有付费档位或功能门槛。

## 快速开始

1. 在 Obsidian 的 **设置 → 第三方插件 → 社区插件市场**搜索 **SnapVault** 并安装；也可以从 GitHub Releases 下载 `main.js`、`manifest.json`、`styles.css`，放入知识库的 `.obsidian/plugins/snapvault-backup/` 后启用。
2. 打开 SnapVault 设置，点击 **新建备份计划**，选择本地文件夹或阿里云 OSS，填写目标配置并保存。也可以点击 **导入** 读取此前导出的计划文件，再检查配置、补充凭据并启用。
3. 点击计划卡片上的 **立即备份…**，选择全量或增量并确认。首次备份总是全量。完成后可运行 **验证恢复点**，再尝试恢复到新文件夹。

需要 **Obsidian 桌面版 1.11.4 或更新版本**（Windows / macOS / Linux）。保存、编辑或导入计划都不会自动立即备份，也不会弹出备份确认框；自动任务仅在 Obsidian 打开时运行。

## 使用前请了解

- **导出不是备份，也不是迁移历史**：导出文件只保存计划配置，不包含笔记、恢复点或备份历史；默认也不包含 OSS 凭据。如果主动开启敏感凭据选项，导出文件会含明文访问令牌，请妥善保管并在导入后删除。恢复点仍保存在你配置的本地目录或 OSS 中。
- **备份不是同步**：不会双向同步、合并冲突或写回当前知识库。恢复目标是独立的新文件夹，可再用 Obsidian 打开检查。
- **不是端到端加密**：备份内容可由目标账户读取，请使用私有 OSS Bucket 和最小权限 RAM 凭据，或选择可信的本地目标。
- **保留清理是延迟释放**：到期不会立即释放全部磁盘空间；如果你需要提前删除已过期版本，请阅读确认对话框并使用“立即彻底清理”。OSS 开启版本控制时，旧对象版本仍按 OSS 规则保留。
- **保留自己的备份习惯**：请定期验证恢复并保留独立副本，不要只依赖任何单一插件保护唯一一份重要笔记。
- **大附件限制**：当前每个文件单独整体读取和上传，超大附件可能受内存或 OSS 单对象限制；适合以笔记和一般附件为主的知识库。

## 赞助与支持

SnapVault 由 **StayCurrent** 独立开发，采用 MIT 开源协议。如果它帮到了你，可以自愿到 [爱发电 · 请 SnapVault 作者喝一杯咖啡](https://afdian.com/a/staycurrent) 表示鼓励。**赞助完全自愿，不会解锁功能、不是购买服务，也不影响任何功能的使用。** 主界面底部会显示可选赞助卡片，只打开该公开页面，不经过插件付款。

## 更多文档

- [中文使用指南](docs/使用指南.md)：安装、备份计划、OSS 配置、恢复与常见问题
- [隐私说明](PRIVACY.md) · [安全说明](SECURITY.md) · [OSS 最小权限策略模板](docs/OSS-RAM-POLICY.md)
- [更新日志](CHANGELOG.md) · [架构说明](docs/ARCHITECTURE.md) · [上架指引](docs/上架Obsidian社区插件指南.md) · [赞助与 Funding 配置](docs/赞助与Funding链接指南.md)

## License

[MIT](LICENSE) © StayCurrent

SnapVault 是独立项目，与 Obsidian 官方及阿里云不存在隶属、合作或背书关系。Obsidian 是其权利人的商标。

---

<details id="english-version">
<summary><strong>English Version — Core Features, Quick Start &amp; Usage Notes (click to expand)</strong></summary>

### Core features

- **Full and incremental recovery points.** The first backup is a full backup. After that, choose Full only or Full + scheduled incremental. Every recovery point contains a complete manifest and can be restored directly without replaying earlier incrementals in order.
- **Flexible schedules.** Use a fixed interval, a startup check that runs when the chosen interval has elapsed, or incremental intervals measured from the latest successful full. Intervals support minutes, hours, or days.
- **Local folders or Alibaba Cloud OSS.** Back up to an external drive, NAS mount, or your own private OSS bucket. Each plan has one destination; create separate plans for local and cloud copies.
- **Import / export backup plans (1.1.0).** Use Import and Export beside New backup plan. Export all plans or select a subset as a versioned JSON file. **Sensitive credentials are excluded by default.** You may explicitly enable “Also export OSS access credentials” to include the selected OSS plans’ AccessKey ID, AccessKey Secret and Security Token (if any) as plain text—use this only for a secure migration. Backup contents, recovery history and local runtime state are never included. Import previews the file and lets you check only the plans you want; selected plans are added as new paused plans with fresh IDs, existing plans are never overwritten, and nothing starts automatically. You can import just one plan.
- **Transparent retention and explicit deep cleanup (1.1.0).** Expired points first leave the recovery list and readable folders. Unique hidden data then waits through a 7-day trash grace period and a 7-day GC grace period by default, and later successful backups advance deletion. The main page shows pending trash recovery points, pending GC objects, the space they still occupy, and the last cleanup time. After a clear danger confirmation, Purge expired now permanently deletes expired, non-minimum-count-protected data immediately, while retained recovery points and shared objects stay protected. The same rules apply to local folders and OSS.
- **Readable backup folders.** Save the original Markdown alongside checksummed snapshots so you can open a point-in-time folder directly. Choose complete files only, or changed-only Markdown/files modes to reduce incremental copies.
- **Verification and safe restore.** Content is deduplicated by SHA-256 and verified. Deep-verify a recovery point, then restore everything or selected paths into a new folder outside the live vault. SnapVault never overwrites notes currently in use.
- **Efficient incremental storage.** Unchanged files are not uploaded to OSS again. A full backup rechecks content and repairs missing or wrong-sized objects.
- **Security and privacy.** No telemetry, ads, author-operated servers, or account required. OSS credentials stay in local Obsidian SecretStorage and are never written to plugin data.json, the vault, or manifests. Exports exclude credentials by default. Only when you explicitly enable the sensitive-credentials option are the selected OSS plans’ credentials written as plain text to that JSON; treat the file like a password and delete it after import.
- **Chinese / English interface.** Switch language in settings. The interface, plan editor, dialogs, disclaimer, and progress notifications all have English versions.
- **Completely free.** Every backup, verification, restore, and cleanup feature is available without payment. There are no paid tiers or feature gates.

### Quick start

1. In Obsidian, open Settings → Community plugins → Community plugins marketplace, search for SnapVault, and install it. Alternatively, download main.js, manifest.json, and styles.css from GitHub Releases and place them in `.obsidian/plugins/snapvault-backup/` inside your vault.
2. Open SnapVault settings and select New backup plan. Choose a local folder or Alibaba Cloud OSS, fill in the destination settings, and save. You can also select Import to load a previously exported plan file, review it, supply any required credentials, and enable it.
3. Select Back up now… on the plan card, choose Full or Incremental, and confirm. The first backup is always full. After it completes, run Verify recovery point and try restoring into a new folder.

Requires **Obsidian desktop 1.11.4 or newer** on Windows, macOS, or Linux. Saving, editing, or importing a plan never starts a backup immediately and never opens a backup confirmation dialog. Automatic backups run only while Obsidian is open.

### Before you start

- **Export is not a backup and does not migrate history.** The export file stores plan configuration only—no notes, recovery points, or backup history, and no OSS credentials by default. If you explicitly opt in to sensitive credentials, the file contains plain-text access tokens; store it securely and delete it after import. Recovery points remain in the local folder or OSS destination you configured.
- **Backup is not sync.** SnapVault does not perform two-way sync, merge conflicts, or write changes back to your live vault. Restores go to a separate new folder that you can open in Obsidian for inspection.
- **Not end-to-end encrypted.** Backup content can be read by anyone with access to the destination account. Use a private OSS bucket with least-privilege RAM credentials, or a trusted local destination.
- **Retention frees space gradually.** Expiry does not immediately release all disk space. Read the confirmation dialog and use Purge expired now if you need to remove expired versions early. With OSS versioning enabled, older object versions remain subject to OSS rules.
- **Keep your own backup habits.** Verify restores regularly and retain independent copies. Do not rely on any single plugin as the only protection for important notes.
- **Large-attachment limits.** Each file is currently read and uploaded as a whole. Very large attachments may hit memory or OSS single-object limits. SnapVault is best suited to vaults dominated by notes and ordinary attachments.

### Support and license

SnapVault is independently developed by **StayCurrent** under the MIT License. If it helps you, you may optionally [buy the author a coffee on Afdian](https://afdian.com/a/staycurrent). **Support is entirely voluntary, unlocks no features, and is not a purchase of services.** It never affects any plugin functionality. The optional card at the bottom of settings only opens that public page; payments do not pass through the plugin.

<p align="center"><img src="assets/snapvault-logo.png" width="88" alt="SnapVault logo"></p>

[MIT](LICENSE) © StayCurrent

SnapVault is an independent project and is not affiliated with, endorsed by, or partnered with Obsidian or Alibaba Cloud. Obsidian is a trademark of its respective owner.

</details>
