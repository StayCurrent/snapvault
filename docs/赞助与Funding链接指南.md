# SnapVault 赞助与 Funding 链接指南（中国开发者）

> 目标：在不违反 Obsidian Community 规则的前提下，接受用户自愿的“请作者喝杯咖啡”赞助。  
> 重要原则：**用公开的第三方支持页面 URL，通过 manifest `fundingUrl` 和社区 Profile 的 Funding links 展示；不要把个人收款二维码、付款截图或支付表单嵌进插件。**
>
> **当前状态（1.0.2）：** 作者公开名已是 `StayCurrent`，GitHub 主页为 [https://github.com/StayCurrent](https://github.com/StayCurrent)。作者的爱发电公开支持页是 [https://afdian.com/a/staycurrent](https://afdian.com/a/staycurrent)，已写入 `manifest.json` 的 `fundingUrl` 与 `.github/FUNDING.yml`，并列为 npm package `funding` 字段。自 1.0.1 起主设置页底部有一张可选的“请作者喝咖啡”赞助卡片：它只读取 manifest 的 `fundingUrl`，以普通 HTTPS 外链在新标签页打开爱发电，不含二维码、内嵌支付页或付款表单。README 与隐私政策均明确披露此自愿赞助链接；不赞助不影响任何功能。

## 1. Obsidian 允许什么

- Obsidian 的插件提交要求要求：接受财务支持时使用 manifest 的 `fundingUrl` 链接到财务支持服务，例如 Buy Me a Coffee、GitHub Sponsors 等公开页面；不接受捐赠就保持 `fundingUrl` 缺省。
- `fundingUrl` 可以是单个 URL，也可以是“名称 → URL”的对象；Obsidian 会在插件目录中显示为支持/赞助链接。
- community.obsidian.md 的 Profile → Funding links 同样用于展示支持链接，会显示在你的个人主页和名下条目。
- 插件必须仍然免费：自愿赞助不能解锁功能、不能变成付费墙，也不能因不赞助而限制功能。
- **0.6.1 之前移除的微信个人收款二维码不能重新直接嵌回设置页。** 个人微信收款码、支付宝收款码图片不是第三方支持页面链接，仍是高风险/不合规做法。不要用 README 的二维码图片绕过。

官方依据：[Submission requirements for plugins](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)、[Developer policies](https://docs.obsidian.md/community-directory/developer-policies)、[Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin)。

## 2. 中国开发者较方便的方式

### 方案 A：爱发电（推荐优先了解，面向中国大陆支持者）

1. 打开 [爱发电](https://afdian.com)，注册创作者账号。
2. 按平台要求完成身份/创作者验证与收款设置（以爱发电当前规则为准）。
3. 创建一个公开支持页或“请作者喝咖啡”方案，例如名为“请 SnapVault 作者喝杯咖啡”。
4. 页面说明要明确：**纯自愿赞助；不解锁插件功能；不购买服务；没有付费档；赞助不会影响备份/恢复。** 若选择带回报的方案，要确保回报不是把插件功能变成付费，且符合平台规则。
5. 发布后复制公开页面 URL（例如 `https://afdian.com/a/你的名字`），确认未登录也能打开。
6. 支付、退款、发票、提现由爱发电及其支付渠道处理；插件不接触、不读取、不存储支付信息。

爱发电对大陆用户支付较方便；但它在 Obsidian 审核中的呈现仍是“第三方公开支持页面”，最终以目录审核为准。不要在该页面嵌入或宣传付费插件功能。

### 方案 B：GitHub Sponsors（如你的账号/地区符合资格）

1. 打开 [GitHub Sponsors](https://github.com/sponsors)，查看你的地区是否支持成为被赞助开发者及收款要求。
2. 按 GitHub 要求完成税务/银行或支持的地区收款方式。
3. 启用 Sponsors 后使用 `https://github.com/sponsors/你的GitHub用户名`。
4. 这是开发者最集成的渠道，但中国大陆个人是否能顺畅开通/提现要看 GitHub 当时支持列表；若不可用，不要强行绕过，改选爱发电等。

### 方案 C：Ko-fi / Buy Me a Coffee 等

- 使用其公开主页 URL，如 `https://ko-fi.com/你的名字`、`https://www.buymeacoffee.com/你的名字`。
- 需要确认其 Stripe / PayPal 等收款方式是否支持中国大陆个人。支持者用微信/支付宝是否方便也取决于对应服务。
- 同样禁止把个人收款码截图放回插件设置。

### 不建议

- 插件设置页重新内嵌微信/支付宝个人收款二维码。
- 在插件内做“打赏后解锁”“赞助码”等付费墙。
- 使用需要登录或含追踪统计的短链接隐藏真实去向；`fundingUrl` 应是用户能看懂的去向。
- 用虚假的“官方认证”“Obsidian 官方”名义募款；插件不是官方产品。

## 3. SnapVault 1.0.2 已更新的文件

三处（建议同时配置）：

1. **`manifest.json`**：已加入 `fundingUrl`：

   ```json
   {
     "fundingUrl": "https://afdian.com/a/staycurrent"
   }
   ```

   将来有多个渠道时可使用对象格式（示例，当前未启用）：

   ```json
   {
     "fundingUrl": {
       "爱发电（请作者喝咖啡）": "https://afdian.com/a/你的名字",
       "GitHub Sponsors": "https://github.com/sponsors/你的GitHub用户名"
     }
   }
   ```

2. **`.github/FUNDING.yml`**：已加入 `custom: ["https://afdian.com/a/staycurrent"]`；GitHub 仓库若提供 Sponsor 按钮会使用此链接。
3. **`package.json`**：已加入 `"funding": "https://afdian.com/a/staycurrent"`。
4. **`README.md`**：已新增自愿赞助说明与“请 SnapVault 作者喝杯咖啡”公开链接，并明确功能免费、赞助不解锁功能、不经过插件付款。
5. **`src/ui/settings-tab.ts` + `styles.css`**：主界面底部渲染可选赞助卡片（`renderSponsorCard`）。只有 manifest 的 `fundingUrl` 是合法 HTTPS URL 时才显示；按钮只是 `<a target="_blank" rel="noopener noreferrer">` 外链，不存在收款码、iframe、支付表单或付款信息处理。`README.md` 与 `PRIVACY.md` 已按 Obsidian 对插件自己界面内静态支持信息的披露要求明确说明，无付费功能/门槛。
6. **仍需作者手动操作：** community.obsidian.md → Profile → Funding links → Add funding link，名称可填“爱发电（请作者喝杯咖啡）”，URL 填上面的爱发电地址。它不会随 GitHub 推送自动设置。

修改 manifest 属于插件发布内容变化：

- 版本号已升为 `1.0.2`；manifest/package/package-lock/versions/构建产物/文档都已同步。以后修改 manifest 时仍须递增版本并创建新的 GitHub Release。
- 重跑测试/构建；manifest 描述仍需 ≤250 字符且不能含冗余 “Obsidian”。
- 推送 GitHub 默认分支，创建新版本 tag/Release，上传 main.js、manifest.json、styles.css 三个独立附件。
- 不要覆盖旧的失败/已发布 tag。

## 4. 建议的公开支持页文案（可改）

中文：

> SnapVault 是免费的开源插件，全量/增量备份、验证、恢复、保留清理等所有功能都不需要付费。如果它帮到了你，可以自愿请作者喝一杯咖啡作为鼓励。赞助不会解锁任何功能，也不代表购买服务；不赞助完全不影响使用。支付由第三方平台处理，插件不会读取或保存支付信息。

English:

> SnapVault is a free and open-source plugin. Every backup, verification, restore, and retention feature works without payment. If it helps you, you may voluntarily buy the author a coffee as a thank-you. A contribution does not unlock features or purchase a service, and not contributing has no effect on usage. Payment is handled by the third-party platform; the plugin never reads or stores payment information.

## 5. 税务与合规提醒

- 个人赞助收入是否应税、是否需要申报，按你所在地法律和平台规则处理；本指南不是税务或法律意见。
- 爱发电等平台可能要求实名与提现手续费/结算周期，以平台为准。
- 不要在支持页面承诺插件官方背书、投资回报或付费功能。
- Obsidian 审核人员可能会按当时政策审核 `fundingUrl` 的目标页面；保持页面透明、公开，且只提供与插件功能无关的自愿赞助。

## 6. 当前 SnapVault 状态与下一步

- 已配置公开 URL `https://afdian.com/a/staycurrent` 到 manifest `fundingUrl`、`.github/FUNDING.yml`、package `funding` 和 README；主设置页底部显示可选赞助卡片并仅打开该公开外链。插件内仍无 QR/支付流程/付费功能，README 与隐私说明已披露。
- 发布步骤：将 1.0.2 源码推送到 GitHub 默认分支 → 创建精确 tag `1.0.2` 的新 Release → 上传 `main.js`、`manifest.json`、`styles.css` 三个独立附件。不要复用旧 tag。
- 作者还需在 community.obsidian.md 的 Profile → Funding links 填入同一 URL；等待/请求审核新 Release 后，Obsidian 目录会显示支持链接。请自行确认爱发电页面公开可访问、说明透明且提现/税务合规。
