import type { UiLanguage } from "./core/types";

let currentLanguage: UiLanguage = "zh";

export function setUiLanguage(language: UiLanguage): void {
  currentLanguage = language;
}

export function getUiLanguage(): UiLanguage {
  return currentLanguage;
}

/** Explicit inline translation for dynamic/formatted text. */
export function tr(zh: string, en: string): string {
  return currentLanguage === "en" ? en : zh;
}

/**
 * English dictionary for static UI literals. Render boundaries call
 * localizeDom(), so translations stay central and language changes re-render
 * the same components in place.
 */
const EN: Record<string, string> = {
  "数据与凭据": "Data & credentials",
  "OSS 的 AccessKey ID 与 Secret 保存在本机 Obsidian SecretStorage，不写入插件 data.json、知识库或备份清单。恢复点是带校验值的开放格式；即使本地索引丢失，也能从目标端重建并恢复到新文件夹。":
    "OSS AccessKey ID and Secret are stored only in local Obsidian SecretStorage—not in data.json, your vault, or manifests. Recovery points are an open, checksummed format; even if the local index is lost they can be rebuilt from the target and restored to a new folder.",
  "SnapVault 没有遥测，也不会连接作者控制的服务器。只有测试连接时会写入并删除一个探测对象；备份仅写入你选择的目标，清理仅处理属于本插件且已过期的数据。删除计划不会删除目标上已经存在的备份。":
    "SnapVault has no telemetry and never connects to an author-operated server. Only Test connection writes and deletes a probe object; backups go only to your chosen target, and cleanup only touches expired data owned by this plugin. Deleting a plan never deletes existing backups at the target.",
  "为你的第二大脑，守住每一个时间点。": "Protect every point in time for your second brain.",
  "一款面向 Obsidian 库的定时备份插件，支持全量备份、增量备份，可自定义备份策略。备份目标支持本地目录、阿里云 OSS 等远程存储，同时支持自动清理过期备份，守护你的笔记文件，降低文件丢失风险。":
    "A scheduled backup plugin for your Obsidian vault. It supports full backup and incremental backup with customizable backup rules. You can back up your vault to local folders, remote storage such as Alibaba Cloud OSS, and set automatic cleanup for outdated backups to protect your notes from data loss.",
  "本地目录": "Local folder",
  "阿里云 OSS": "Alibaba Cloud OSS",
  "Markdown 原文": "Markdown source",
  "全量 + 增量": "Full + incremental",
  "启用的备份计划": "Enabled plans",
  "最近一次成功备份": "Latest successful backup",
  "运行状态": "Status",
  "严正声明": "Important disclaimer",
  "SnapVault 并非 Obsidian 官方备份插件，与 Obsidian 官方不存在隶属、合作或背书关系。受 Obsidian、操作系统、插件或云服务版本差异影响，备份或恢复仍可能出现错误。使用者需要自行注意日常备份，并定期验证恢复，避免出现文件丢失。":
    "IMPORTANT: SnapVault is not an official Obsidian backup plugin and is not affiliated with, endorsed by, or partnered with Obsidian. Backup or restore may still fail because of differences in Obsidian, operating-system, plugin, or cloud-service versions. You must maintain your own backups and verify restores regularly to avoid data loss.",
  "备份计划": "Backup plans",
  "每个计划独立保存定时规则、保留策略、凭据和备份历史。卡片默认折叠，点击标题可展开完整详情与操作。": "Each plan keeps its own schedule, retention rules, credentials, and backup history. Cards start collapsed—select a plan title to reveal its full details and actions.",
  "新建备份计划": "New backup plan",
  "开始保护你的知识库": "Start protecting your vault",
  "添加一个备份到的目标文件夹或阿里云 OSS Bucket，完成首次全量备份，再验证一次恢复。新设备也可以添加指向旧备份的目标，通过“从备份恢复”找回知识库。":
    "Add a destination folder or an Alibaba Cloud OSS bucket, complete the first full backup, then verify a restore. A new device can also point at an existing backup target and recover your vault with Restore from backup.",
  "创建第一个备份计划": "Create your first backup plan",
  "立即备份…": "Back up now…",
  "验证恢复点": "Verify recovery point",
  "从备份恢复…": "Restore from backup…",
  "编辑": "Edit",
  "暂停": "Pause",
  "启用": "Enable",
  "删除": "Delete",
  "运行范围": "Operating scope",
  "仅桌面端。自动备份只在 Obsidian 打开且网络可达时运行；关闭应用、休眠或离线期间不会备份，下次打开后只补一次。":
    "Desktop only. Automatic backups run only while Obsidian is open and the network is reachable. Nothing runs while the app is closed, asleep, or offline; when it opens again, overdue work is caught up once.",
  "隐私边界": "Privacy boundary",
  "1.0 不提供端到端加密，备份以可读形式保存在本地目标或 OSS。请使用私有 Bucket 与最小权限 RAM 凭据；本插件无遥测。":
    "Version 1.0 does not provide end-to-end encryption. Backups are stored in readable form at the local target or OSS. Use a private bucket and least-privilege RAM credentials; this plugin has no telemetry.",
  "备份与恢复": "Backup and restore",
  "每个时间点都生成独立、完整的可读备份文件夹与校验恢复点。历史回滚通过“从备份恢复”完成，当前知识库不会被覆盖。":
    "Every recovery point produces an independent, complete readable folder and a checksummed recovery point. Historical rollback is done through Restore from backup and never overwrites the current vault.",
  "尚未备份": "No backup yet",
  "任务进行中": "Task in progress",
  "等待配置": "Awaiting setup",
  "运行良好": "Healthy",
  "等待首次备份": "Waiting for first backup",
  "可读备份文件夹：已关闭（仍保留可校验恢复点）": "Readable backup folders: off (checksummed recovery points are still kept)",
  "可读备份文件夹：将在下一次成功备份后生成": "Readable backup folders will be generated after the next successful backup",
  "上次错误：": "Last error: ",
  "任务运行时请保持 Obsidian 打开；中断不会破坏已有恢复点。": "Keep Obsidian open while a task runs; interruption never damages existing recovery points.",
  "删除备份计划": "Delete backup plan",
  "删除计划": "Delete plan",
  "界面语言": "Language",
  "简体中文": "简体中文",
  "立即备份": "Back up now",
  "本次备份方式": "Backup mode for this run",
  "无历史时自动转为全量": "First run automatically becomes full",
  "全量备份": "Full backup",
  "重新读取全部文件并核对目标端对象，生成完整、可独立校验的恢复点。": "Read all files again and check target objects to create a complete, independently verifiable recovery point.",
  "当前计划仅全量": "Full-only plan",
  "更稳妥": "More thorough",
  "增量备份": "Incremental backup",
  "只处理新增、修改、删除和重命名的文件，生成新的完整清单，速度更快、上传更少。": "Process only added, changed, deleted, and renamed files; create a new complete manifest with less work and upload.",
  "日常推荐": "Recommended routine",
  "确认后才会开始备份，过程中请保持 Obsidian 打开。关闭应用不会影响已有恢复点。": "Backup starts only after confirmation. Keep Obsidian open during the run; closing the app does not affect existing recovery points.",
  "取消": "Cancel",
  "确定并立即备份": "Confirm and back up now",
  "已有任务正在运行，请等待完成后再手动备份。": "Another task is running. Wait for it to finish before starting a manual backup.",
  "从备份恢复": "Restore from backup",
  "恢复会先下载并校验到临时目录，全部通过后才写入新位置。当前知识库不会被修改。": "Restore first downloads and verifies into a temporary folder; only after everything passes is it written to the new location. Your current vault is never modified.",
  "重新扫描备份集": "Rescan backup sets",
  "选择备份系列（按设备分别保存）": "Choose a backup series (one per device)",
  "选择恢复时间点": "Choose a recovery point",
  "恢复到新文件夹（必须在当前知识库之外）": "Restore to a new folder (must be outside the current vault)",
  "只恢复部分文件或文件夹（可选）": "Restore only selected files or folders (optional)",
  "每行一个知识库相对路径，例如：folder/某篇笔记.md\n留空表示恢复整个快照": "One vault-relative path per line, for example: folder/My Note.md\nLeave empty to restore the whole snapshot",
  "关闭": "Close",
  "开始恢复": "Start restore",
  "正在扫描目标中的 SnapVault 备份集…": "Scanning the target for SnapVault backup sets…",
  "这个目标里没有发现可恢复的 SnapVault 备份集。请确认目标与凭据正确，且之前已经成功完成过备份。": "No restorable SnapVault backup sets were found at this target. Check the target and credentials, and make sure a backup has completed successfully.",
  "未知设备": "Unknown device",
  "正在读取恢复点列表…": "Loading recovery points…",
  "这个备份系列中没有任何恢复点。": "This backup series has no recovery points.",
  "正在读取并校验恢复点清单…": "Loading and verifying the recovery-point manifest…",
  "这是完整清单：增量恢复点也可以直接恢复，不需要先套用旧恢复点。": "This is a complete manifest: an incremental recovery point can be restored directly, without applying older recovery points first.",
  "请确认时间点、恢复位置和可选路径，然后开始恢复。": "Confirm the recovery point, destination, and optional paths, then start the restore.",
  "清单读取或校验失败，不能从该恢复点恢复。": "The manifest could not be read or verified; this recovery point cannot be restored.",
  "没有可恢复的清单。": "No restorable manifest.",
  "请填写恢复到哪个新文件夹。": "Enter a new folder to restore into.",
  "正在准备恢复…": "Preparing restore…",
  "已恢复": "Restored",
  "重试恢复": "Retry restore",
  "编辑备份计划": "Edit backup plan",
  "添加备份计划": "Add backup plan",
  "调整你的备份计划": "Adjust your backup plan",
  "为知识库建立一条可恢复的备份线": "Create a recoverable backup history for your vault",
  "每次成功备份都会生成带校验值的恢复点，以及按毫秒时间点和类型命名的可读备份文件夹。": "Every successful backup creates a checksummed recovery point and a readable folder named with a millisecond timestamp and backup type.",
  "基础信息": "Basics",
  "给计划一个清晰的名字，并决定是否参与自动备份。": "Give the plan a clear name and choose whether it participates in automatic backups.",
  "计划名称": "Plan name",
  "新建计划默认使用“知识库备份 + 今日日期”，也可以改成自己容易识别的名称。": "A new plan defaults to “Vault backup + today’s date”; you can change it to any name you recognize.",
  "启用这个计划": "Enable this plan",
  "保存后在计划卡片上可以随时暂停或重新启用。": "You can pause or re-enable it from the plan card after saving.",
  "备份目标": "Backup destination",
  "每个计划只绑定一个目标。需要本地与云端双份备份时，请分别创建两个计划。": "Each plan has one destination. To keep both local and cloud copies, create two plans.",
  "目标类型": "Destination type",
  "修改目标会开始新的备份历史；旧目标上的备份不会被删除，仍可通过恢复向导找回。": "Changing the destination starts a new backup history. Backups at the old target are not deleted and can still be recovered with the restore wizard.",
  "选择一个你信任、且有足够空间的位置。": "Choose a location you trust with enough free space.",
  "本地 / 外接盘 / NAS 挂载目录": "Local / external drive / mounted NAS folder",
  "备份到的目标文件夹": "Destination folder",
  "填写绝对路径。不能位于知识库内部，也不能包含知识库；同一块硬盘上的另一个文件夹不防硬盘损坏。": "Enter an absolute path outside the vault; it must not contain the vault either. Another folder on the same disk does not protect against disk failure.",
  "地域与 Bucket": "Region and bucket",
  "Bucket 应为私有。建议使用只授予该 Bucket 和备份前缀所需权限的 RAM 子账号。": "Use a private bucket and a RAM sub-account granted only the permissions needed for this bucket and backup prefix.",
  "地域": "Region",
  "对象前缀": "Object prefix",
  "插件只在这个前缀下维护自己的备份集。留空表示使用 Bucket 根路径。": "SnapVault keeps its backup sets only under this prefix. Leave empty to use the bucket root.",
  "自定义 Endpoint（可选）": "Custom endpoint (optional)",
  "只填 HTTPS 协议和主机名；留空则根据 Bucket 与地域自动生成。": "Enter only an HTTPS scheme and hostname; leave empty to generate it from the bucket and region.",
  "凭据已保存在本机 Obsidian SecretStorage。留空保持已保存凭据；两项都填写则替换。": "Credentials are stored in local Obsidian SecretStorage. Leave both empty to keep saved credentials; fill both to replace them.",
  "仅保存在本机 Obsidian SecretStorage，不写入 data.json、知识库或日志。": "Stored only in local Obsidian SecretStorage—never in data.json, your vault, or logs.",
  "备份内容": "Backup content",
  "决定备份哪些文件，以及每次备份是否另外保存可直接浏览的原始文件文件夹。": "Choose which files to back up and whether each backup also publishes a browsable folder of original files.",
  "备份范围": "Backup scope",
  "“笔记与附件”不包含 .obsidian、.trash、.git 和隐藏文件。": "“Notes and attachments” excludes .obsidian, .trash, .git, and hidden files.",
  "笔记与附件（推荐）": "Notes and attachments (recommended)",
  "笔记、附件与安全的 Obsidian 配置": "Notes, attachments, and safe Obsidian configuration",
  "可读备份文件夹（每次备份的 Markdown 原文）": "Readable backup folders (Markdown source for each backup)",
  "全量备份的文件夹始终保存完整原始文件。选择“仅本次变化”时，增量文件夹只写相对上一恢复点新增或内容修改的 .md/全部文件，删除与重命名以隐藏恢复点清单为准；普通“仅 Markdown”或“全部文件”模式每个时间点都保存完整副本，占用更多空间。":
    "Full backup folders always contain the complete source files. With a “changed files only” choice, an incremental folder writes only .md files (or all files) added or modified relative to the previous recovery point; deletions and renames are authoritative in the hidden recovery manifest. The regular Markdown or All files modes keep a complete copy for every recovery point and use more space.",
  "完整 Markdown 原文（每个时间点复制全部 .md）": "Complete Markdown source (copies all .md at every recovery point)",
  "仅本次变化的 Markdown（增量只写新增/修改的 .md，推荐省空间）": "Changed Markdown only (incrementals write only added/modified .md; recommended for lower storage use)",
  "完整全部文件（含附件，每个时间点重复保存）": "Complete all files (includes attachments; repeats everything at every recovery point)",
  "仅本次变化的全部文件（增量只写新增/修改文件，含附件）": "Changed files only (incrementals write only added/modified files, including attachments)",
  "关闭（只保留校验快照）": "Off (keep checksummed snapshots only)",
  "每个时间点文件夹只包含原始笔记，不放清单、状态或其他内部文件；内部校验数据位于点前缀的 .snapvault 目录，插件界面不显示。": "Each timestamp folder contains only original notes—no manifests, state, or other internal files. Internal checksum data lives under the dot-prefixed .snapvault directory and is hidden from SnapVault lists.",
  "备份节奏": "Backup schedule",
  "自动备份只在 Obsidian 桌面端打开时运行；关闭期间不会执行。": "Automatic backups run only while desktop Obsidian is open; nothing runs while it is closed.",
  "备份策略": "Backup strategy",
  "可以选择只做全量备份，或在全量备份之间增加定时增量备份。": "Choose full backups only, or add scheduled incremental backups between full backups.",
  "仅全量备份": "Full backups only",
  "全量 + 定时增量": "Full + scheduled incremental",
  "全量备份方式": "Full backup method",
  "两种方式的全量设定相同，都会用于下方的“定时增量”计算。": "Both methods share the same full-backup settings, which also define the limit for scheduled increments below.",
  "按周期备份：从第一次启动/启用起，每满间隔执行一次全量": "Fixed interval: every full interval counted from first start/enable",
  "启动后检查：启动时若距上次全量已满间隔，则在延迟时间后执行一次全量": "Startup check: if the full interval has elapsed at startup, run one full after the delay",
  "例如 1": "e.g. 1",
  "知识库备份 20261219": "Vault backup 20261219",
  "分钟": "Minutes",
  "小时": "Hours",
  "天": "Days",
  "全量备份间隔": "Full backup interval",
  "以第一次启动/启用计划的时间为基准，每满该间隔执行一次全量备份。例如 2 天。间隔可选分钟、小时或天。": "Counted from the first start/enable, run a full backup every interval, for example every 2 days. Units: minutes, hours, or days.",
  "全量检查间隔": "Full-check interval",
  "每次启动后检查：距上次成功全量已满该间隔（全新计划视为已满）才执行。设为 1 天即“判断今日是否执行过全量，没有就补做一次”。": "At each startup check whether this interval has elapsed since the last successful full (a new plan counts as elapsed). Set 1 day to mean “if no full has run today, catch up once after startup”.",
  "启动后延迟（秒）": "Delay after startup (seconds)",
  "若启动时检查到全量备份已到期，则在启动后多少秒启动一次全量备份。例如 10 秒。可填 1–86400。": "If a full backup is due at startup, start one this many seconds later—for example 10 seconds. Enter 1–86400.",
  "例如 10": "e.g. 10",
  "定时增量间隔": "Scheduled incremental interval",
  "每次成功全量后，以该全量时间为基准，每满此间隔执行一次增量备份，直到下一次全量。间隔可选分钟/小时/天，且不能超过全量备份的设定间隔。": "After each successful full, run an incremental every interval measured from that full until the next full. Units: minutes/hours/days. It cannot exceed the full backup interval.",
  "例如 30": "e.g. 30",
  "例如：全量间隔 1 天，定时增量 30 分钟 → 全量完成后每 30 分钟增量一次，直到下一次全量。若填写的定时增量大于全量间隔，保存时会提示错误且不会保存。": "Example: full every 1 day and incremental every 30 minutes → after each full, run an incremental every 30 minutes until the next full. If the incremental interval exceeds the full interval, saving is rejected.",
  "保存计划只保存设置，不会立即开始备份。周期方式按固定锚点计时；启动后检查方式仅在每次 Obsidian 启动/插件加载后判断，持续运行期间不会自动补做全量。需要现在备份时，请主动点击计划卡片上的“立即备份…”。": "Saving only stores settings and never starts a backup. Fixed interval runs on a grid anchored to first start/enable; startup check runs only when Obsidian starts/reloads the plugin. Use Back up now… on the plan card when you need a backup immediately.",
  "保留与清理": "Retention and cleanup",
  "保留策略以成功恢复点为单位，过期清理只处理属于本计划的数据。": "Retention counts successful recovery points; cleanup touches only data owned by this plan.",
  "保留天数": "Retention days",
  "早于这个天数的恢复点会在后续成功备份清理时先从列表和可读备份文件夹移除；隐藏的校验数据仍受回收宽限期保护。": "Recovery points older than this are first removed from the list and readable folders by a later successful-backup cleanup. Hidden checksummed data remains protected by the trash grace period.",
  "至少保留的恢复点数": "Minimum recovery points to keep",
  "即使早于保留天数，也始终保留最近这么多个成功恢复点。": "Always keep at least this many latest successful recovery points even if they are older than the retention window.",
  "到期不等于立刻释放磁盘空间：默认还要经过 7 天回收宽限和 7 天 GC 宽限，只有后续成功备份（或手动“立即彻底清理”）才会真正删除隐藏的唯一数据对象。上述宽限对本地目录与阿里云 OSS 同样适用；仍被保留恢复点引用的共享对象会继续保留。": "Expiry does not free disk space immediately: by default there are two grace periods—7 days in trash, then 7 days awaiting GC. Only a later successful backup (or the manual Purge expired backups now action) physically deletes unique hidden objects. The same rules apply to local folders and Alibaba Cloud OSS; shared objects still referenced by retained recovery points stay protected.",
  "导入": "Import",
  "导出": "Export",
  "全选": "Select all",
  "全不选": "Clear all",
  "立即彻底清理": "Purge expired now",
  "立即清理已过期备份": "Clean up expired backups now",
  "到期不等于立刻释放磁盘空间：默认还要经过 7 天回收宽限和 7 天 GC 宽限，只有后续成功备份（或手动“立即清理已过期备份”）才会真正删除隐藏的唯一数据对象。该按钮只处理已过期且不受最少保留数保护的恢复点；受保护的最新恢复点及其共享对象继续保留。上述规则对本地目录与云厂商对象存储同样适用。": "Expiry does not free disk space immediately: by default there are two grace periods—7 days in trash, then 7 days awaiting GC. Only a later successful backup, or Clean up expired backups now, physically deletes unique hidden objects. This action only handles recovery points that are expired and not protected by the minimum-retained count; protected recent recovery points and their shared objects remain. The same rules apply to local folders and object storage from any cloud provider.",
  "导入文件过大，不像是 SnapVault 备份计划导出文件。": "The import file is too large to be a SnapVault backup-plan export.",
  "文件不是有效的 JSON。": "The file is not valid JSON.",
  "这不是 SnapVault 的备份计划导出文件。": "This is not a SnapVault backup-plan export file.",
  "不支持的备份计划导出文件版本。": "This backup-plan export version is not supported.",
  "导出文件必须明确标记不包含凭据，且插件不会导入任何凭据。": "The export must explicitly state that it contains no credentials; SnapVault never imports credentials.",
  "导出文件没有包含任何备份计划。": "The export file contains no backup plans.",
  "导出文件包含过多备份计划（最多 200 个）。": "The export file contains too many backup plans (maximum 200).",
  "导入文件包含无效的备份计划。": "The import file contains an invalid backup plan.",
  "导入文件包含无效的备份计划，所有计划均未导入。": "The import file contains an invalid backup plan; no plans were imported.",
  "没有选择要导出的备份计划。": "No backup plans were selected for export.",
  "一次最多导出 200 个备份计划。": "At most 200 backup plans can be exported at once.",
  "这个 OSS 计划还没有保存凭据。请先点击“编辑”填写 AccessKey ID 与 AccessKey Secret，再启用。": "This OSS plan has no saved credentials. Select Edit, enter its AccessKey ID and AccessKey Secret, then enable it.",
  "安全提示：1.0 的云备份不是端到端加密。拥有 OSS Bucket 权限的人可以看到备份内容与文件路径。插件免费且不提供任何付费功能。": "Security note: 1.0 cloud backups are not end-to-end encrypted. Anyone with access to the OSS bucket can see backup contents and file paths. The plugin is free with no paid features.",
  "测试连接": "Test connection",
  "确认保存": "Save plan",
  "AccessKey ID 和 AccessKey Secret 需要同时填写，或同时留空沿用已保存凭据。": "Enter both AccessKey ID and AccessKey Secret, or leave both empty to use saved credentials.",
  "正在测试连接、写入和读回…": "Testing connection, write, and read-back…",
  "请填写 OSS AccessKey ID 和 AccessKey Secret。": "Enter the OSS AccessKey ID and AccessKey Secret.",
  "正在保存…": "Saving…",
  "本地文件夹 / 外接盘 / 已挂载 NAS": "Local folder / external drive / mounted NAS",
  "本地或 NAS 目标文件夹": "Local or NAS destination folder",
  "填写绝对路径；NAS 须先由操作系统挂载，Windows 可直接填写 UNC 共享路径（\\\\服务器\\共享名\\文件夹）。凭据由系统或 NAS 客户端管理，插件不保存 SMB 密码。目标不能位于知识库内部或包含知识库；同一硬盘上的另一文件夹不防硬盘损坏。": "Enter an absolute path. Mount the NAS through your operating system first; on Windows you may enter a UNC share path (\\\\server\\share\\folder). The OS or NAS client manages credentials—SnapVault never stores SMB passwords. The target cannot be inside or contain the vault; another folder on the same disk does not protect against disk failure.",
  "对象存储协议": "Object-storage protocol",
  "S3 兼容对象存储（Beta）": "S3-compatible object storage (Beta)",
  "阿里云 OSS（原生接口）": "Alibaba Cloud OSS (native API)",
  "S3 兼容对象存储（AWS Signature V4）": "S3-compatible object storage (AWS Signature V4)",
  "阿里云 OSS 使用原生驱动；AWS S3、Cloudflare R2、MinIO 等 S3 兼容服务使用 AWS Signature V4（Beta，请先在测试 Bucket 验证）。请按存储商文档填写 Endpoint 与 Region。": "Alibaba Cloud OSS uses its native driver. AWS S3, Cloudflare R2, MinIO and other S3-compatible services use AWS Signature V4 (beta—test with a non-critical bucket first). Enter Endpoint and Region according to your provider's documentation.",
};

function translateTrimmed(text: string): string | undefined {
  return EN[text];
}

/** Translate a complete Chinese UI message when it is a known static phrase. */
export function localizeText(text: string): string {
  if (currentLanguage !== "en") return text;
  const trimmed = text.trim();
  const mapped = translateTrimmed(trimmed);
  if (!mapped) return text;
  return text.replace(trimmed, mapped);
}

/**
 * Translate rendered static text and common attributes. Dynamic strings are
 * translated explicitly with tr() at their formatting sites.
 */
export function localizeDom(root: HTMLElement): void {
  if (currentLanguage !== "en") return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Node[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const value = node.nodeValue;
    if (!value || !/[\u4e00-\u9fff]/.test(value)) continue;
    const translated = localizeText(value);
    if (translated !== value) node.nodeValue = translated;
  }
  root.querySelectorAll<HTMLElement>("[placeholder], [aria-label], [title]").forEach((element) => {
    for (const attr of ["placeholder", "aria-label", "title"]) {
      const value = element.getAttribute(attr);
      if (value) element.setAttribute(attr, localizeText(value));
    }
  });
}
