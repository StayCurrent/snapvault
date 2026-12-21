# SnapVault 上架 Obsidian 社区目录：1.1.0 完整提交指引

> 核对日期：2026-12-19。流程依据 Obsidian 官方开发者文档当时版本；提交前可再次打开文末官方链接确认。
>
> 本文假设你已经注册 GitHub 与 Obsidian Community 账号，但还不熟悉要上传哪些文件、怎样创建仓库、Release 和提交。照着做即可。你不需要把 GitHub 密码、Obsidian 密码、OSS AccessKey 或令牌发给任何人。

## 0. 先看现状：已经改好什么，下一步做什么

SnapVault **1.1.0** 已针对 Obsidian 社区目录规则更新：

- `manifest.json` 的 `description` 已改为 **217 个 ASCII 字符的单行英文描述**（上限 250），以句号结尾，且不含规则禁止的冗余单词“Obsidian”。完整中文、英文描述和关键词保留在 README 与设置页，不再塞进 manifest。
- 自 0.6.1 起已从插件源码、样式、翻译、产物中移除旧版**应用内微信收款二维码/捐赠卡片**与二维码 PNG；1.1.0 没有广告、付费档位、支付流程、二维码或付款表单。已按官方允许方式配置 manifest `"fundingUrl": "https://afdian.com/a/staycurrent"`（另见 `.github/FUNDING.yml`），指向公开的爱发电支持页；主设置页底部新增一张明确披露的可选赞助卡片，仅读取该 manifest URL 并用普通外链在新标签页打开爱发电，插件本身不处理付款。
- `id` 仍是 `snapvault-backup`，不含 `obsidian`，`isDesktopOnly: true`；`version` 为 `1.1.0`；根目录有 MIT `LICENSE`、README、manifest。
- 类型检查、生产构建与 **63 项自动化测试（12 个测试文件）**通过；已检查新 `main.js` 不含旧捐赠文案/二维码。
- 修复了 0.6.1 读取旧版恢复点时误报“恢复点清单缺少有效的备份文件夹名称。”的兼容性问题：自 0.6.2 起同时读取 0.3–0.5 的连字符时间戳名称与新版的紧凑数字名称，新备份仍使用紧凑格式。
- 自 0.6.3 起新增可选的“仅本次变化的 Markdown”和“仅本次变化的全部文件”可读文件夹模式；1.1.0 继续沿用。全量文件夹完整，增量文件夹只写相对上一恢复点新增/内容变化的文件；现有“完整 Markdown/完整全部文件”计划不自动迁移，需编辑计划手动选择新模式才会减少 OSS 重复副本。
- 自 0.6.4 起新增品牌 logo（向上备份箭头 + 保护盾）与左侧边栏 Ribbon 快捷入口：点击 SnapVault 图标打开设置；0.6.5 改用实心填充 `currentColor` 图形并修复语言下拉白块；0.6.6 定位并修复 Ribbon 图标仍被淡化的根因（Hero 容器 CSS 类 `.snapvault-logo` 与 Obsidian 给自定义图标 SVG 自动添加的类同名，导致图标被套上薄荷色、边框、背景与容器尺寸），同时把备份计划重设计为高辨识度、默认收起、点击/键盘展开单张详情的手风琴卡片。
- **0.6.7 修复 Obsidian 自动审查报告的全部 Error：** 去掉所有直接 `.style.*` 赋值（改用 CSS 状态类与 `setCssStyles`）；设置页不再直接创建 h2/h3/h4，统一用 `new Setting(...).setHeading()`；manifest 英文描述改为 217 字符且不含冗余单词 “Obsidian”，不再提到该商标。另清理了 overlay 的 `document.createElement`、popout-safe timers、控制字符正则、CSS `!important`、冗余断言和已弃用的公共 schedule 输入。
- **0.6.8 界面与赞助准备：** 顶部深绿色改为一个克制的低对比渐变（去掉亮光与点阵）；备份计划区移动到 Hero 下方并增加独立高亮面板、图标、更大标题和计划数量徽标；新增《赞助与 Funding 链接指南》，保持插件内无 QR/付款界面。
- **1.0.1 界面与赞助更新：** 主界面深绿色 Hero 改为主题自适应中性浅色渐变；新建计划按钮使用独立的亮蓝色，与其他青绿色信息图标区分；主设置页底部新增可选“请作者喝咖啡”赞助卡片，读取 manifest `fundingUrl` 并只打开爱发电外链；语言选择器英文标签缩短为 Language 且禁止换行；修复编辑计划选择本地时因缺少 `.snapvault-form-group.is-collapsed` 规则导致 OSS 字段仍显示的问题。
- **1.0.2 作者信息：** manifest `author` 从占位名改为 `StayCurrent`，`authorUrl` 指向 `https://github.com/StayCurrent`；package 的 author/homepage 同步。
- **1.1.0 计划迁移与保留状态：** 新增“导入 / 导出”按钮；可导出全部或勾选的部分计划为版本化 JSON。敏感 OSS 凭据（AccessKey ID、AccessKey Secret、可选 Security Token）**默认绝不导出**；只有用户主动勾选敏感选项才会明文包含所选 OSS 计划的凭据并显著警告。导入先整体校验并预览，可全选/全不选/逐个勾选，仅将所选的一个或多个计划作为新的暂停计划导入，不覆盖现有计划；旧版不含凭据的导出仍兼容。包含凭据的导出在确认后只保存所选 OSS 计划的凭据到本机 SecretStorage，否则需编辑补填才能启用。主界面显示待回收恢复点、待 GC 对象与占用字节；计划编辑页说明两阶段约14天宽限及OSS同样适用；新增二次确认“立即彻底清理”，对本地与OSS立即删除已过期且不受最少保留数保护的唯一对象，共享对象保留。README 增加独立 English 介绍、英文界面截图和四项截图；当前测试62项（12个文件）。
- 新的本地发布包是 `release/snapvault-1.1.0-obsidian-plugin-only.zip` 与完整包 `release/snapvault-1.1.0.zip`。
- 准备了只含应该上传到 GitHub 源码仓库的压缩包：`release/snapvault-1.1.0-github-source.zip`。

还需你本人完成（我没有你的 GitHub 登录态，不能替你点击）：

1. 新建公开 GitHub 仓库并上传/推送**源码**。
2. 在该仓库创建 tag 为 **`1.1.0`** 的 GitHub Release，并上传**三个构建附件**。
3. 登录 community.obsidian.md，关联 GitHub，New plugin 填仓库 URL，提交。

### 上架前的最后质量检查（强烈建议）

自动审查主要检查格式、安全、政策。自动化测试不能证明真实阿里云 OSS 和真实 Obsidian 界面已完全正常。当前真实 OSS 联调及真实 Obsidian 点击/视觉测试仍需你完成：

- [ ] 在一份**测试知识库**安装 1.1.0：应只有 main.js、manifest.json、styles.css 三个文件；重载。检查中文/English 切换、严正声明英文、排版没有截断、进度浮窗、右上角。
- [ ] 本地目标：分别测试“仅全量”“全量+定时增量”、按周期/启动后检查、分钟/小时/天、保存不自动备份、手动全量与增量、验证、恢复到外部新文件夹。
- [ ] 真实私有 OSS 测试：Test connection → 首次全量 → 改笔记/新增/删除/改附件 → 增量 → 验证 → 恢复到新文件夹 → 保留清理。若想节省 OSS 重复副本，编辑计划把可读文件夹改为“仅本次变化的全部文件”或“仅本次变化的 Markdown”；确认全量文件夹完整、增量文件夹只出现新增/修改文件，未变化的 OSS 旧可读目录不被修改。不要用唯一重要笔记库做第一次测试。
- [ ] 确认没有在公开仓库放真实 Bucket 凭据、AccessKey、个人笔记、带真实路径/笔记内容的截图或本机状态文件。

这属于发布质量责任，不是让你伪造结果。README 当前仍诚实标注真实 OSS 和真实 Obsidian UI 验证未在本开发环境完成；你做完真实测试后再把状态更新为你的实际结果。若只是先提交审核，也可保持诚实说明。

## 1. 你要上传的三类东西（区别很重要）

| 用途 | 具体内容 | 上传位置 |
|---|---|---|
| GitHub 源码仓库 | README.md、LICENSE、manifest.json、**styles.css**、源码 `src/`、测试 `tests/`、文档 `docs/`、PRIVACY.md、SECURITY.md、CHANGELOG.md、package.json、package-lock.json、tsconfig.json、vitest.config.ts、esbuild.config.mjs、`.gitignore`、`.github/` | GitHub 仓库默认分支 `main` 的文件树 |
| GitHub Release 附件 | 构建产物 `main.js`、`manifest.json`、`styles.css` | GitHub 仓库右侧 Releases 的**单独三个附件** |
| 给社区目录提交的入口 | 你的公开 GitHub 仓库 URL | community.obsidian.md → Plugins → New plugin |

**不要上传到 GitHub 源码里的本地内容：**

- `node_modules/`：依赖缓存，很大，`npm ci` 可重建；`.gitignore` 已忽略。
- `dist/` 中旧预览文件、`test-output/`、`release/` 中的 zip 归档：不是源码，不必放进源码提交；避免把旧版本/个人测试产物一起公开。
- AccessKey、Secret、`.env`、本机 `state.json`、真实笔记、用户配置、日志、你的 OneDrive 路径截图。
- `main.js` 已在 `.gitignore` 中，可不上传到源码树；但**必须**作为 Release 附件上传。`styles.css` 是可编辑的样式源码（不是构建生成的），**必须保留在 GitHub 源码仓库根目录**；同时它也要作为 Release 附件上传，否则用户安装后无样式或自动构建会缺少样式源文件。不要把 GitHub 源码仓库替换成只有 `main.js`、`manifest.json`、`styles.css` 的插件安装包。

`manifest.json` 在两个位置都需要：源码仓库根目录一份（目录在提交时读取 HEAD 的 manifest），Release 附件一份。它们必须内容一致，都是版本 `1.1.0`。

## 2. 第一步：创建 GitHub 仓库并推送源码

### 2.1 先解压准备好的源码包

完整项目目录或 `release/snapvault-1.1.0-github-source.zip` 都可以。为减少把 `node_modules`/release 归档误传的风险，推荐使用源码包：

1. 在 Windows 资源管理器打开本次交付的 `snapvault\release`。
2. 找到 `snapvault-1.1.0-github-source.zip`，右键“全部解压缩”到一个**单独的空文件夹**，例如：

   ```text
   C:\Users\你的Windows用户名\Documents\snapvault-github
   ```

3. 打开该文件夹，应直接看到 `README.md`、`LICENSE`、`manifest.json`、`src`、`docs`、`.github` 等；不要再套一层多余目录作为仓库根。

如果你选择直接用正在开发的 `snapvault` 项目目录，也可以，但 `.gitignore` 没忽略 `release/` 等目录时请逐项 `git status` 核对，不要把旧 zip 一起提交。**下面以解压后的干净源码目录为例。**

### 2.2 创建 GitHub 空公开仓库

1. 浏览器打开 [github.com/new](https://github.com/new)。
2. Repository name：例如 `snapvault-obsidian`（可自取，只要 URL 你喜欢）。
3. 选择 **Public**。官方审核必须能读取源码，Private 不行。
4. **不要**勾选 “Add a README file”、`.gitignore` 模板或 license；我们已有文件，空仓库最好推送。
5. 点 **Create repository**。
6. 新仓库页面会显示远程 URL，类似 `https://github.com/你的账号/你的仓库名.git`，复制它。

### 2.3 在解压目录推送（Git 已安装）

在解压目录空白处按住 Shift 右键，选择“在此处打开 PowerShell 窗口”或在 PowerShell 中 `cd` 到该目录。依次执行：

```powershell
git --version
git config --global user.name "你的 GitHub 显示名"
git config --global user.email "你的 GitHub 注册邮箱"
git init -b main
git add .
git status
```

`git status` 应只显示本项目源码、测试、文档，没有 `node_modules`、`release/*.zip`、`.env` 或其他个人文件。确认后：

```powershell
git commit -m "Initial SnapVault 1.1.0 source"
git remote add origin https://github.com/<你的GitHub账号>/<你的仓库名>.git
git push -u origin main
```

把 `<...>` 换成真实账号/仓库名。首次 push 可能弹出浏览器 GitHub 登录或 Git Credential Manager 授权，登录你自己的账号并允许即可；不要把密码/验证码发给别人。若提示 `remote origin already exists`，可先 `git remote set-url origin <你的URL>`。

如果 PowerShell 里没有 `git`，安装 [Git for Windows](https://git-scm.com/download/win) 后重开窗口。也可用 GitHub Desktop：File → Add local repository 选解压目录 → Publish repository → 确认 Public、不要勾选 Keep this code private。

### 2.4 在 GitHub 网页核对源码

刷新你的仓库页面：

- 页面顶部标记为 Public；
- 默认分支 main 根目录能看到 README.md（应自动显示说明）、LICENSE、manifest.json、src/、docs/ 等；
- 打开 `manifest.json`，`"version"` 是 `"1.1.0"`，`description` 是单行英文 ≤250，`"fundingUrl"` 是 `"https://afdian.com/a/staycurrent"`。
- 没有 AccessKey、真实笔记、`node_modules`、`release/` 大归档等意外内容。

若忘记把 `.github` 隐藏目录放上去，不影响首次基本提交，但建议保留 CI 配置。源码包已包含它；GitHub 网页拖拽有时忽略点开头目录。

## 3. 第二步：创建 GitHub Release（1.1.0）

官方安装器不是下载你的 zip 包，而是从与你 manifest 版本相同的 GitHub Release 下载三个指定文件名。**tag 必须完全等于 `1.1.0`，不要写成 `v1.1.0`。**

### 3.1 先确认三个本地附件

在开发项目根目录已有构建好的三个文件：

- `snapvault\main.js`：约 274 KiB（281,055 字节），第一行以 `/* SnapVault 1.1.0 - ... */` 开头；
- `snapvault\manifest.json`：version `1.1.0`，description 217 字符；
- `snapvault\styles.css`：约 44 KB（45,441 字节）。

最省事：打开 `snapvault\release`，把 `snapvault-1.1.0-obsidian-plugin-only.zip` 解压到单独文件夹，里面正好是这三个文件；上传时从解压目录分别选三个文件。或者直接用原项目根目录的三个文件。

如果自己重新构建，须在项目目录用 Node 24 运行 `npm test`、`npm run build`；当前环境构建产物已验证。**不要手动打开/格式化 manifest，也不要重命名附件。**

### 3.2 创建并发布 Release（网页版）

1. 打开你的 GitHub 仓库 → 右侧 **Releases** → **Draft a new release**（或 Releases → Create a new release）。
2. 点 **Choose a tag**，输入 `1.1.0`，选择 **Create new tag: 1.1.0 on publish**（或 existing tag 若已建）。
3. Target 选 `main`。
4. Release title：`SnapVault 1.1.0`（可自定）。
5. Release notes 可粘贴以下简短中英文（可加你自己的测试结果，但不要夸大）：

   ```text
   SnapVault 1.1.0

   Scheduled full or full + timed incremental backups for Obsidian, to local folders or Alibaba Cloud OSS. Includes readable Markdown backups, verification, safe restore to a new folder, automatic retention cleanup, progress display, and Chinese/English UI.

   This release removes the in-app donation QR for community-directory compliance and uses a concise marketplace-compliant manifest description.
   ```

6. 找到 “Attach binaries by dropping them here or selecting them.”，选择/拖入三个文件，文件名必须分别是：
   - `main.js`
   - `manifest.json`
   - `styles.css`

   等三个附件上传进度都完成。可额外再附 `snapvault-1.1.0.zip`（可选），但不能用它替代三个独立附件。
7. 确认没有勾选“Set as a pre-release”/Draft。点击 **Publish release**。
8. 发布后刷新 Releases 页面：应有 tag `1.1.0`、Latest 标记、三个 assets。点开 `manifest.json` 附件确认 version 1.1.0；不要只看 zip。

### 3.3 如果 tag/Release 出了错

- 附件少了或传错：在本次尚未被目录提交/下载前，可以编辑该 Release 重新上传正确附件。不要上传错误版本号。
- 如果网页误建了旧 tag，先修正 Tag/Release；不要同时保留一个错误 tag 干扰自动审查。
- 以后升级（例如已经发布过当前 1.1.0 后修复新问题）：先更新仓库 manifest/package 版本并提交，重新构建 main.js/styles.css，再创建新版本号（例如 `1.1.1`）的 tag 与新 Release 上传附件。不要重复用已发布 tag 放不同内容；若之前已经创建过 0.6.1–1.0.2 的仓库或 Release，请不要覆盖，直接推送当前 1.1.0 并创建 `1.1.0` 新 Release。

## 4. 第三步：在 community.obsidian.md 正式提交

这是新的官方社区目录入口；**不需要**去 obsidian-releases 仓库编辑 `community-plugins.json` 或提 PR（旧教程才那样做）。

1. 打开 [community.obsidian.md](https://community.obsidian.md)，用你的 Obsidian Community 账号登录。若页面要求邮箱验证，先完成。
2. 在 Profile 找到 GitHub → **Connect**，用浏览器登录并授权。它只需要读取你的公开 GitHub 信息，用来确认你拥有要提交的仓库。未连接无法提交。
3. 补全个人资料可选：Username（小写字母/数字/连字符）、显示名、简介；不必公开私人信息。
4. 左侧 **Plugins** → **New plugin**。
5. 表单：
   - **GitHub repository URL**：填 `https://github.com/<你的账号>/<仓库名>`（网页地址，通常末尾没有 `.git`）。
   - **Owner**：选择你自己，或你所属组织（本指南先选自自己）。
6. 阅读并勾选同意 Developer policies 的确认；确认你会维护插件，无法维护时移除或转交。
7. 点击 **Submit**。
8. 提交后目录会处理默认分支 HEAD 的 `manifest.json` 并自动审查。留意注册邮箱和目录通知（可在 Profile 启用 Action required notifications）；按页面提示修正。

### 审核反馈怎么处理

- 如果是仓库 URL、标签、README、缺失资产等可修正问题：改对应内容。若改了插件代码/版本号，必须升到新的 `x.y.z`（例如当前之后的 `1.1.1`），重新跑测试/构建/推送，并创建匹配的新 GitHub Release；只改说明或上传漏掉的当前版本附件时不要乱升版本。
- 如果是描述、隐私披露或内嵌捐赠等政策问题：按官方意见修正；自0.6.1起已移除旧微信 QR，1.1.0继续沿用。不要只删除提示而保留问题内容。
- 自动审查无错误后，仍需等待目录发布/审核。**提交不等于已上架**，不要在通过前对外宣称“Obsidian 官方认证”。
- 首次收录后，后续更新不需要再次 New plugin；更新 manifest 版本 + 新 GitHub Release 三附件即可。

## 5. 最简单的一条龙顺序

1. 把 `snapvault-1.1.0-github-source.zip` 解压到空目录。
2. GitHub 网页 New public repository，不初始化文件。
3. 在解压目录执行 `git init -b main` → `git add .` → `git commit` → `git remote add origin 你的URL` → `git push -u origin main`。
4. 确认 GitHub 页面根目录 README/LICENSE/manifest 正确、仓库 Public。
5. GitHub 仓库 Releases → Draft new release → tag `1.1.0` → 上传根目录三个文件 `main.js` `manifest.json` `styles.css` → Publish。
6. community.obsidian.md 登录 → 关联 GitHub → Plugins → New plugin → 填仓库网页 URL → 提交。
7. 关注邮箱/目录反馈，按提示修复；通过后在另一台干净 Obsidian 的社区插件市场搜索 SnapVault 安装验证。

## 6. 官方参考（提交前可再核对）

- [Submit your plugin](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin)：公开 GitHub 仓库、Release tag=manifest version、上传 main.js/manifest.json/styles.css、community.obsidian.md 提交。
- [Set up and claim](https://docs.obsidian.md/community-directory/set-up-and-claim)：登录、Connect GitHub、New plugin 填表。
- [Submission requirements for plugins](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)：description ≤250 字符、句号结尾、fundingUrl 规则、桌面 API 必须 isDesktopOnly。
- [Developer policies](https://docs.obsidian.md/community-directory/developer-policies)：禁止混淆/遥测/自更新/动态广告，披露网络与外部路径用途，LICENSE/版权。
- [Plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines)：清理资源、UI 文案、避免不安全 innerHTML、样式使用 CSS 等。
- [Manifest reference](https://docs.obsidian.md/Manifest)

## 7. 本次已由我完成的改动与未代做的事

已完成：manifest 描述合规、移除应用内二维码捐赠、旧版可读文件夹名称兼容修复、新增仅变化可读文件夹模式、新增品牌 logo 与左侧边栏快捷入口并修复图标样式冲突、备份计划折叠卡片重设计、自动化审查错误修复、1.0.0 接入爱发电 `fundingUrl` 与 GitHub FUNDING、1.0.1 修复语言标签换行与本地/OSS 分组隐藏并改为中性浅色 Hero 与蓝色新建按钮、1.0.2 公开作者改为 StayCurrent 与 GitHub 主页、1.1.0 新增可选敏感凭据导出的计划导入导出与保留清理透明状态/手动彻底清理、README 中英双语与英文截图、源码/文案/样式/测试/文档同步、版本1.1.0、重新构建、63项自动化测试通过、新发布 zip 与源码 zip。

未代做：没有登录你的 GitHub/Obsidian Community 账号；没有替你创建仓库、提交 commit/push、创建 Release、点 Submit；没有完成真实 OSS 和真实 Obsidian UI 的手动测试。这些是你提交前/提交时要亲自核对和操作的步骤。若 GitHub 页面、命令报错或审核返回具体英文提示，把报错截图/文本贴回来即可继续逐项处理。
