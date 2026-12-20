<p align="center">
  <img src="assets/snapvault-logo.png" width="112" alt="SnapVault logo">
</p>

<h1 align="center">SnapVault</h1>

<p align="center"><strong>为你的 Obsidian 知识库，留住每一个可恢复的时间点。</strong><br>
定时备份 · 版本快照 · 校验恢复 · 本地目录 / 阿里云 OSS</p>

一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。备份目标支持本地目录、阿里云 OSS 等远程存储，同时支持自动清理过期备份，守护你的笔记文件，降低文件丢失风险。适合希望保存多个历史版本、定期校验备份并能在需要时找回旧笔记的用户；支持本地目录与远程OSS目录存储，不是同步工具。

A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules. You can back up your vault to local folders, remote storage such as Alibaba Cloud OSS, and set automatic cleanup for outdated backups to protect your notes from data loss.

<p align="center">
  <a href="https://afdian.com/a/staycurrent">☕ 请作者喝一杯咖啡</a> ·
  <a href="docs/使用指南.md">中文使用指南</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="PRIVACY.md">隐私说明</a>
</p>

## 界面预览

<p align="center">
  <img src="assets/screenshots/settings-overview.png" width="820" alt="SnapVault 1.0.2 主界面：简介、备份计划与运行状态">
</p>

<p align="center"><sub><strong>主界面</strong>：备份计划位于最醒目的位置，默认折叠为紧凑卡片，点击“详情”展开。</sub></p>

<p align="center">
  <img src="assets/screenshots/plan-editor-local.png" width="820" alt="SnapVault 添加备份计划：选择本地目标时只显示本地目录配置">
</p>

<p align="center"><sub><strong>添加 / 编辑备份计划</strong>：选择本地目标时只显示本地目录配置；切换到阿里云 OSS 才显示对应的 OSS 字段。</sub></p>

<p align="center">
  <img src="assets/screenshots/sponsor-and-info.png" width="820" alt="SnapVault 主界面下方：自愿赞助卡片、隐私与运行范围说明">
</p>

<p align="center"><sub><strong>自愿赞助与说明</strong>：赞助入口只是通往公开支持页的外链，不解锁任何功能。</sub></p>

> 截图来自 Obsidian 1.16.1 中运行的 SnapVault 1.0.2；图中本地路径为演示值。

## 核心功能

- **全量与增量恢复点**：首次备份为全量；之后可选择仅全量，或“全量 + 定时增量”。每个恢复点都有完整清单，恢复时不必按增量顺序逐个重放。
- **灵活定时**：支持固定间隔、每次启动时检查是否到期，以及从最近一次成功全量起计算增量周期；间隔可按分钟、小时或天设置。
- **本地或阿里云 OSS 双目标**：可备份到外接盘、NAS 挂载目录，或你自己的私有 OSS Bucket。每个计划绑定一个目标，可分别建立本地与云端计划。
- **可读的原始备份文件夹**：默认额外保存 Markdown 原文，可直接打开某个时间点的文件夹阅读；也可选择完整所有文件，或“仅新增/变化的 Markdown / 文件”，减少增量副本占用。
- **校验与安全恢复**：内容按 SHA-256 去重并验证；可深度验证恢复点，再把全部或选定路径恢复到**当前知识库之外的新文件夹**，不会覆盖正在使用的笔记。
- **自动保留与清理**：按天数与最少保留恢复点数自动管理历史；过期恢复点先进入可恢复的回收阶段，再清理不再被引用的对象。
- **省资源的增量存储**：未变化的文件不会在 OSS 重复上传；全量备份会重新校验文件并修复缺失或损坏的对象。
- **安全与隐私**：无遥测、无广告、无作者控制的服务器，也不需要账号。OSS 凭据保存在本机 Obsidian SecretStorage，不写入插件 `data.json`、知识库或备份清单。
- **贴心的使用体验**：中文 / English 界面；支持查看最近一次备份与验证状态；备份、验证、恢复时在右上角显示进度卡片。
- **完全免费**：所有备份、验证、恢复与清理功能都不需要付费，没有付费档位或功能门槛。

## 快速开始

1. 在 Obsidian 的 **设置 → 第三方插件 → 社区插件市场**搜索 **SnapVault** 并安装；也可以从 GitHub Releases 下载 `main.js`、`manifest.json`、`styles.css`，放入知识库的 `.obsidian/plugins/snapvault-backup/` 后启用。
2. 打开 SnapVault 设置，点击 **新建备份计划**，选择本地文件夹或阿里云 OSS，填写目标配置并保存。建议先使用测试知识库或单独的测试备份目录。
3. 点击计划卡片上的 **立即备份…**，选择全量或增量并确认。首次备份总是全量。完成后可运行 **验证恢复点**，再尝试恢复到新文件夹。

需要 **Obsidian 桌面版 1.11.4 或更新版本**（Windows / macOS / Linux）。保存或编辑计划不会自动立即备份，也不会弹出备份确认框；自动任务仅在 Obsidian 打开时运行。

## 使用前请了解

- **备份不是同步**：不会双向同步、合并冲突或写回当前知识库。恢复目标是独立的新文件夹，可再用 Obsidian 打开检查。
- **不是端到端加密**：备份内容可由目标账户读取，请使用私有 OSS Bucket 和最小权限 RAM 凭据，或选择可信的本地目标。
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
