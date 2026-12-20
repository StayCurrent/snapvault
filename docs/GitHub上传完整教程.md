# SnapVault 1.0.0：GitHub 上传完整教程（从零到可提交审核）

> 面向不熟悉 GitHub 的维护者。目标：把你的 `snapvault` GitHub 仓库从当前的“只有 3 个安装附件”恢复为完整源码仓库，并准备好 Obsidian 审核所需的 Release。
>
> 本文日期：2026-12-20。所有页面名称以 GitHub 英文界面为准；如果浏览器显示中文，找对应含义的按钮即可。

## 0. 先分清两件完全不同的事

SnapVault 上架需要两类上传，内容不能互相替代。

| 上传到哪里 | 上传什么 | 为什么 |
|---|---|---|
| **GitHub 仓库（源代码）** | `snapvault-1.0.0-github-source.zip` **解压后的全部内容** | Obsidian 审核人员读 README、LICENSE、manifest、源码、测试，并从源码构建检查。 |
| **GitHub Release 的附件** | `snapvault-1.0.0-obsidian-plugin-only.zip` **解压后的三个文件**：`main.js`、`manifest.json`、`styles.css` | Obsidian 用户实际下载安装的构建产物。 |

你现在的 GitHub 仓库里只有 `main.js`、`manifest.json`、`styles.css`，说明上传的是第二类安装包；缺少 README、LICENSE、源码等，**不能提交社区目录**。请按下面步骤把完整源码恢复进仓库。Release 的两个包不要混淆。

## 1. 准备好文件

### 1.1 下载最新文件

从本次交付位置取得：

- `snapvault\release\snapvault-1.0.0-github-source.zip`：完整源码包（已修正，包含 `styles.css`、`README.md`、`LICENSE`、`manifest.json`、`assets/`、`src/`、`tests/`、`docs/` 等；不包含 `main.js`、`node_modules`、旧的 QR 图片）。
- `snapvault\release\snapvault-1.0.0-obsidian-plugin-only.zip`：安装附件包，解压后是 `main.js`、`manifest.json`、`styles.css` 三个文件。

### 1.2 解开源码包

在资源管理器中右键 `snapvault-1.0.0-github-source.zip` → **全部解压缩**，目标文件夹例如：

```text
C:\Users\你的Windows用户名\Documents\snapvault-github
```

打开该文件夹，根目录应该直接看到：

```text
.gitignore
.github/
assets/
CHANGELOG.md
docs/
esbuild.config.mjs
LICENSE
manifest.json
package-lock.json
package.json
PRIVACY.md
README.md
SECURITY.md
src/
styles.css
tests/
tsconfig.json
versions.json
vitest.config.ts
```

如果打开后先看到的是一个同名子文件夹，说明多套了一层；真正要上传的是它里面这些内容。`.github`、`.gitignore` 是点开头的隐藏项，在资源管理器“查看 → 显示 → 隐藏的项目”可看到；网页上传即使漏掉这两个，也不影响最基本审核材料，但能包含最好。

### 1.3 检查版本

用记事本/VS Code 打开解压目录的 `manifest.json`。必须看到：

```json
"version": "1.0.0",
"description": "Back up your Obsidian vault on a schedule. ..."
```

**1.0.0** 是当前要上传的版本。如果显示 `0.6.1`–`0.6.8`，你解压的是旧包或旧目录，停止并重新下载上面的源码包。

## 2. 推荐方法：使用 GitHub 网页修复现有仓库

不需要安装 Git，不需要运行命令。适合当前仓库只有 3 个文件的状态。

### 2.1 打开仓库并确认登录正确账号

1. 浏览器打开 `https://github.com/`，确认右上角头像是你自己的 GitHub 账号。
2. 打开 `https://github.com/你的GitHub用户名/snapvault`。
3. 确认页面左上仓库名为 `snapvault`，仓库名旁显示 **Public**。
4. 如果页面 404，检查用户名/仓库名是否写对，或仓库是否还是旧名。旧仓库如已改名，GitHub 会自动重定向。

### 2.2 删除之前上传的 main.js（可选但推荐）

GitHub 源码不需要提交构建后的 `main.js`，因为安装器会从 Release 下载它。现在仓库里的 `main.js` 是之前误传的，可以删除：

1. 仓库文件列表点击 `main.js`。
2. 文件右上方找到垃圾桶 **Delete file**（或 “…” → Delete file）。
3. Commit changes 页面信息可填 `Remove generated main.js from source tree`，点绿色 **Commit changes**。

**不要删除 `manifest.json` 或 `styles.css`**：它们是源码的一部分，接下来会由完整源码覆盖更新。

### 2.3 上传整个源码文件夹内容

1. 回到仓库主页（根目录）。
2. 点击 **Add file** → **Upload files**。
3. 在另一个资源管理器窗口打开已解压的 `snapvault-github` 文件夹，按 `Ctrl+A` 全选里面的所有文件/文件夹（不是只选 manifest）。
4. 把选中的内容拖入 GitHub “Drag files here to add them to your repository” 区域；或者点击 **choose your files** 选择。
5. 等待页面上传列表清空。应显示几十个文件（实际文件约 60 个，含 `src`、`tests`、`docs` 等嵌套目录）。GitHub 网页一次最多 100 个文件，本包未超过限制。
6. 如果 GitHub 提示 `manifest.json` / `styles.css` 等已存在，选择覆盖/替换（replace），因为要把旧版本内容更新成 1.0.0。
7. 页面底部 **Commit changes**：
   - 简短说明填：`Restore complete SnapVault 1.0.0 source tree`
   - 选择直接提交到 `main` 分支（`Commit directly to the main branch`）
   - 点击绿色 **Commit changes**。

如果你浏览器拖拽文件夹不稳定，用下面第 3 节 Git 命令行；不要只拖几个顶层文件。也不要直接上传 zip 本身——GitHub 不会替你解压。

### 2.4 检查恢复是否成功

刷新仓库主页，根目录应显示很多文件和文件夹，至少包括：

```text
.github   assets   docs   src   tests
CHANGELOG.md  esbuild.config.mjs  LICENSE  manifest.json
package-lock.json  package.json  PRIVACY.md  README.md
SECURITY.md  styles.css  tsconfig.json  versions.json  vitest.config.ts
```

点击 `manifest.json`，确认顶部显示：

```json
"version": "1.0.0"
```

也可以直接打开只读原始文件地址强制刷新（Ctrl+F5）：

```text
https://raw.githubusercontent.com/你的GitHub用户名/snapvault/main/manifest.json
```

应看到 `"version": "1.0.0"`、单行英文 description，以及 `"fundingUrl": "https://afdian.com/a/staycurrent"`。

如果网页只显示 `main.js`、`manifest.json`、`styles.css` 三个文件，说明上传的仍是安装包而不是源码包；重新按 1.2 解压正确源码并上传。

## 3. 备选方法：命令行 Git 完整更新

适合本地已安装 Git、愿意复制命令的情况。此处使用**新的克隆目录**，不会动你正在开发的 SnapVault 项目目录。

### 3.1 克隆新仓库

打开 PowerShell：

```powershell
cd C:\Users\你的Windows用户名\Documents
git clone https://github.com/你的GitHub用户名/snapvault.git snapvault-upload
cd snapvault-upload
```

如果目录已存在，删掉旧克隆目录或换一个新名字。克隆下来应该只有之前误传的三个文件。

### 3.2 清掉克隆中的旧工作文件（保留 .git）

```powershell
Get-Location
Get-ChildItem -Force | Where-Object { $_.Name -ne ".git" } | Remove-Item -Recurse -Force
```

确认 `Get-Location` 显示的是 `...\snapvault-upload` 这个专用目录再执行第二行；它只删当前目录中除 `.git` 外的旧文件，用于让最新源码替换旧三文件。**不要对正在开发原项目 `snapvault` 执行！**

### 3.3 放入完整源码并提交

把修正后的 `snapvault-1.0.0-github-source.zip` 解压到 `snapvault-upload` 目录（根目录直接有 manifest、README、src 等）。然后：

```powershell
Get-Content .\manifest.json -Raw
git add -A
git status
```

确认 manifest 是 `"version": "1.0.0"`；`git status` 应显示很多新增文件和旧 main.js 被删除，且没有 `node_modules`、`release/`。再执行：

```powershell
git commit -m "Restore complete SnapVault 1.0.0 source tree"
git push origin main
```

首次推送若要求登录，用浏览器登录自己的 GitHub 账号授权。不要使用别人的 Token。推送完成后回到 GitHub 按 2.4 核对。

### 3.4 如果是从零新建空仓库

如果新建了一个空公开仓库，不涉及删除旧三文件：

```powershell
cd C:\Users\你的Windows用户名\Documents\snapvault-upload
git init -b main
git add -A
git status
git commit -m "Initial SnapVault 1.0.0 source"
git remote add origin https://github.com/你的GitHub用户名/snapvault.git
git push -u origin main
```

三种远程登录失败，可检查 `git remote -v` 是否是正确的新地址：应形如 `https://github.com/你的GitHub用户名/snapvault.git`。仓库必须 Public。

## 4. 上传 GitHub Release 三个附件

源码推上去以后，还需要发布安装附件。Release 不是你仓库根目录文件列表的一部分，它位于仓库右侧的 **Releases**。

1. 解压 `snapvault-1.0.0-obsidian-plugin-only.zip` 到一个单独文件夹，里面应有且只有：
   - `main.js`
   - `manifest.json`
   - `styles.css`
2. 打开 `https://github.com/你的GitHub用户名/snapvault/releases`。
3. 如果已有 `1.0.0` 且三个附件正确，可保留，不必重建；若只有旧 `0.6.1/0.6.2`，新建 draft。
4. 点 **Draft a new release**。
5. **Choose a tag** 输入 `1.0.0` → **Create new tag: 1.0.0 on publish**（tag 必须精确等于 manifest 的 version，不能写 `v1.0.0`）。Target 选 `main`。
6. Release title：`SnapVault 1.0.0`。
7. 在 “Attach binaries” 区域拖入三个独立文件，必须保持原名 `main.js`、`manifest.json`、`styles.css`。等待全部上传完成。可以另外附上安装 zip，但不能替代三个独立附件。
8. 不勾 Draft / pre-release，点击 **Publish release**。
9. 发布后刷新页面确认 tag `1.0.0`、Latest、三个附件都能点开。

不要把 Release 三个附件再上传到源码根目录覆盖整个仓库；也不要把整个源码 zip 当成安装包上传 Release。

## 5. 最后去 Obsidian Community 提交

1. 打开 `https://community.obsidian.md`，登录你的 Obsidian 账号。
2. Profile → GitHub 确认已连接；如断开，重新 Connect。
3. Plugins → **New plugin**；若之前的草稿已经删除且仍提示 `Please wait before trying again.`，不要反复点击，等待或联系官方 Discord `#community-directory` 处理账户冷却。
4. 表单 GitHub repository URL 填：
   ```text
   https://github.com/你的GitHub用户名/snapvault
   ```
5. Owner 选自己，确认同意 Developer policies，提交。

提交的审核材料以默认分支 `main` 的 `manifest.json` 为准；用户实际安装从 tag `1.0.0` 的 Release 下载三个附件，所以 GitHub 仓库和 Release 两处都必须正确。

## 6. 常见错误对照

| 你看到的 | 原因 | 处理 |
|---|---|---|
| 仓库根目录只有 main.js、manifest.json、styles.css | 上传/替换成了安装包 | 解压 git**hub-source** 包，把里面全部源码上传；main.js 删除，styles.css 保留 |
| manifest 仍显示 0.6.1 / 0.6.2 | 旧文件没覆盖或解压旧包 | 重新下载已修正的 1.0.0 source 包，覆盖 manifest 与源码并提交 |
| README、LICENSE 不显示 | 仓库根目录套了多余一层子文件夹或用了只含三文件的包 | 根目录必须直接是 README.md、LICENSE、manifest.json、src/ |
| 上传后没有 src/tests | 只拖了文件没拖文件夹，或浏览器不支持拖拽目录 | 重新拖整个文件夹；或者使用第 3 节 Git 命令 |
| Release 只有 zip | 没有上传三个独立附件 | 编辑/新建 Release，分别上传 main.js、manifest.json、styles.css |
| git push 报 unrelated histories | 在空目录 init 后往已有三文件的仓库强推新历史 | 使用第 3.1–3.3 的 clone 后替换方式，不要强推 |
| 页面仍显示旧版本 | 浏览器缓存/看错仓库 | Ctrl+F5，核对 URL 与 raw 地址里的账号、仓库名、main 分支 |

## 7. 本教程对应的交付文件

- 源码包（上传 GitHub 仓库）：`snapvault\release\snapvault-1.0.0-github-source.zip`
- 安装附件包（上传 Release）：`snapvault\release\snapvault-1.0.0-obsidian-plugin-only.zip`
- 上架审核流程：`snapvault\docs\上架Obsidian社区插件指南.md`

我无法替你登录 GitHub 或点击上传，但按本教程做即可把仓库从“三文件”恢复为完整可审核源码。
