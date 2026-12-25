import path from "node:path";
import { App, Modal, Notice, Setting, setIcon } from "obsidian";
import { SnapVaultError, describeError } from "../core/errors";
import { derivePlanId } from "../core/codec";
import {
  DEFAULT_RETENTION,
  defaultBackupSchedule,
  defaultPlanName,
  validateBackupPlan,
  validateTargetConfig,
} from "../core/settings";
import type {
  BackupPlan,
  BackupProfile,
  BackupStrategy,
  FullScheduleMode,
  OssCredential,
  ReadableBackupMode,
  RetentionConfig,
  TargetConfig,
  TimeUnit,
} from "../core/types";
import type SnapVaultPlugin from "../main";
import { localizeDom, localizeText, tr } from "../i18n";

interface FormState {
  name: string;
  kind: "local" | "oss";
  provider: "aliyun" | "s3";
  localPath: string;
  region: string;
  bucket: string;
  prefix: string;
  endpoint: string;
  accessKeyId: string;
  accessKeySecret: string;
  profile: BackupProfile;
  readableBackups: ReadableBackupMode;
  strategy: BackupStrategy;
  fullMode: FullScheduleMode;
  fullValue: string;
  fullUnit: TimeUnit;
  startupDelaySeconds: string;
  incrementalValue: string;
  incrementalUnit: TimeUnit;
  retentionDays: string;
  minPoints: string;
  enabled: boolean;
}

export class PlanModal extends Modal {
  private readonly state: FormState;
  private localGroup!: HTMLElement;
  private ossGroup!: HTMLElement;
  private hybridGroup!: HTMLElement;
  private fullIntervalGroup!: HTMLElement;
  private startupGroup!: HTMLElement;
  private statusEl!: HTMLElement;
  private buttons: HTMLButtonElement[] = [];

  constructor(
    app: App,
    private readonly plugin: SnapVaultPlugin,
    private readonly existing: BackupPlan | undefined,
    private readonly onSaved: (savedPlan: BackupPlan, wasNew: boolean) => void,
  ) {
    super(app);
    const target = existing?.target;
    const defaultSchedule = defaultBackupSchedule();
    const defaultLocal = path.join(
      path.dirname(plugin.vaultPath),
      `${path.basename(plugin.vaultPath)}-snapvault-backups`,
    );
    this.state = {
      name: existing?.name ?? defaultPlanName(),
      kind: target?.kind ?? "local",
      provider: target?.kind === "oss" ? (target.provider ?? "aliyun") : "aliyun",
      localPath: target?.kind === "local" ? target.path : defaultLocal,
      region: target?.kind === "oss" ? target.region : "cn-hangzhou",
      bucket: target?.kind === "oss" ? target.bucket : "",
      prefix: target?.kind === "oss" ? target.prefix : "snapvault",
      endpoint: target?.kind === "oss" ? (target.endpoint ?? "") : "",
      accessKeyId: "",
      accessKeySecret: "",
      profile: existing?.profile ?? "notes",
      readableBackups: existing?.readableBackups ?? "markdown",
      strategy: existing?.schedule.strategy ?? defaultSchedule.strategy,
      fullMode: existing?.schedule.fullMode ?? defaultSchedule.fullMode,
      fullValue: String(existing?.schedule.fullEvery.value ?? defaultSchedule.fullEvery.value),
      fullUnit: existing?.schedule.fullEvery.unit ?? defaultSchedule.fullEvery.unit,
      startupDelaySeconds: String(existing?.schedule.startupDelaySeconds ?? defaultSchedule.startupDelaySeconds),
      incrementalValue: String(existing?.schedule.incrementalEvery?.value ?? defaultSchedule.incrementalEvery?.value ?? 30),
      incrementalUnit: existing?.schedule.incrementalEvery?.unit ?? defaultSchedule.incrementalEvery?.unit ?? "minute",
      retentionDays: String(existing?.retention.days ?? DEFAULT_RETENTION.days),
      minPoints: String(existing?.retention.minPoints ?? DEFAULT_RETENTION.minPoints),
      enabled: existing?.enabled ?? true,
    };
  }

  private makeSection(icon: string, title: string, description: string): { root: HTMLElement; body: HTMLElement } {
    const root = this.contentEl.createDiv({ cls: "snapvault-form-section" });
    const head = root.createDiv({ cls: "snapvault-form-section-head" });
    const iconEl = head.createDiv({ cls: "snapvault-form-section-icon" });
    setIcon(iconEl, icon);
    const copy = head.createDiv({ cls: "snapvault-form-section-copy" });
    copy.createEl("h4", { text: title });
    copy.createEl("p", { text: description });
    return { root, body: root.createDiv({ cls: "snapvault-form-section-body" }) };
  }

  onOpen(): void {
    const { contentEl } = this;
    this.modalEl.addClass("snapvault-plan-modal");
    this.titleEl.setText(this.existing ? "编辑备份计划" : "添加备份计划");

    const hero = contentEl.createDiv({ cls: "snapvault-modal-hero" });
    const heroIcon = hero.createDiv({ cls: "snapvault-modal-hero-icon" });
    setIcon(heroIcon, this.existing ? "pencil" : "shield-check");
    const heroCopy = hero.createDiv();
    heroCopy.createDiv({ cls: "snapvault-eyebrow", text: "SNAPVOLT · BACKUP PLAN" });
    heroCopy.createEl("h3", { text: this.existing ? "调整你的备份计划" : "为知识库建立一条可恢复的备份线" });
    heroCopy.createEl("p", {
      text: "每次成功备份都会生成带校验值的恢复点，以及按毫秒时间点和类型命名的可读备份文件夹。",
    });

    const basics = this.makeSection("file-text", "基础信息", "给计划一个清晰的名字，并决定是否参与自动备份。").body;
    new Setting(basics)
      .setName("计划名称")
      .setDesc("新建计划默认使用“知识库备份 + 今日日期”，也可以改成自己容易识别的名称。")
      .addText((text) => {
      text.setPlaceholder("知识库备份 20261219").setValue(this.state.name).onChange((value) => {
          this.state.name = value;
        });
      });
    new Setting(basics)
      .setName("启用这个计划")
      .setDesc("保存后在计划卡片上可以随时暂停或重新启用。")
      .addToggle((toggle) => {
        toggle.setValue(this.state.enabled).onChange((value) => {
          this.state.enabled = value;
        });
      });

    const destination = this.makeSection("folder", "备份目标", "每个计划只绑定一个目标。需要本地与云端双份备份时，请分别创建两个计划。").body;
    new Setting(destination)
      .setName("目标类型")
      .setDesc(this.existing
        ? "修改目标会开始新的备份历史；旧目标上的备份不会被删除，仍可通过恢复向导找回。"
        : "选择一个你信任、且有足够空间的位置。")
      .addDropdown((dropdown) => {
        dropdown
          .addOption("local", "本地文件夹 / 外接盘 / 已挂载 NAS")
          .addOption("aliyun", "阿里云 OSS")
          .addOption("s3", "S3 兼容对象存储（Beta）")
          .setValue(this.state.kind === "oss" ? this.state.provider : "local")
          .onChange((value) => {
            this.state.kind = value === "aliyun" || value === "s3" ? "oss" : "local";
            this.state.provider = value === "s3" ? "s3" : "aliyun";
            this.updateTargetVisibility();
          });
      });

    this.localGroup = destination.createDiv({ cls: "snapvault-form-group is-local" });
    new Setting(this.localGroup)
      .setName("本地或 NAS 目标文件夹")
      .setDesc("填写绝对路径；NAS 须先由操作系统挂载，Windows 可直接填写 UNC 共享路径（\\\\服务器\\共享名\\文件夹）。凭据由系统或 NAS 客户端管理，插件不保存 SMB 密码。目标不能位于知识库内部或包含知识库；同一硬盘上的另一文件夹不防硬盘损坏。")
      .addText((text) => {
        text.inputEl.addClass("snapvault-wide-input");
        text.setPlaceholder("例如 D:\\Backups\\MyVault").setValue(this.state.localPath).onChange((value) => {
          this.state.localPath = value;
        });
      });

    this.ossGroup = destination.createDiv({ cls: "snapvault-form-group is-oss" });
    new Setting(this.ossGroup)
      .setName("地域与 Bucket")
      .setDesc("Bucket 应为私有。建议使用只授予该 Bucket 和备份前缀所需权限的 RAM 子账号。");
    new Setting(this.ossGroup).setName("地域").addText((text) => {
      text.setPlaceholder("cn-hangzhou").setValue(this.state.region).onChange((value) => {
        this.state.region = value;
      });
    });
    new Setting(this.ossGroup).setName("Bucket").addText((text) => {
      text.setPlaceholder("my-private-bucket").setValue(this.state.bucket).onChange((value) => {
        this.state.bucket = value;
      });
    });
    new Setting(this.ossGroup)
      .setName("对象前缀")
      .setDesc("插件只在这个前缀下维护自己的备份集。留空表示使用 Bucket 根路径。")
      .addText((text) => {
        text.setPlaceholder("snapvault").setValue(this.state.prefix).onChange((value) => {
          this.state.prefix = value;
        });
      });
    new Setting(this.ossGroup)
      .setName("自定义 Endpoint（可选）")
      .setDesc("只填 HTTPS 协议和主机名；留空则根据 Bucket 与地域自动生成。")
      .addText((text) => {
        text.setPlaceholder("https://oss-cn-hangzhou.aliyuncs.com").setValue(this.state.endpoint).onChange((value) => {
          this.state.endpoint = value;
        });
      });
    const credentialDescription =
      this.existing?.target.kind === "oss" && this.plugin.hasOssCredential(this.existing.id)
        ? "凭据已保存在本机 Obsidian SecretStorage。留空保持已保存凭据；两项都填写则替换。"
        : "仅保存在本机 Obsidian SecretStorage，不写入 data.json、知识库或日志。";
    new Setting(this.ossGroup).setName("AccessKey ID").setDesc(credentialDescription).addText((text) => {
      text.inputEl.autocomplete = "off";
      text.setPlaceholder("LTAI…").setValue("").onChange((value) => {
        this.state.accessKeyId = value;
      });
    });
    new Setting(this.ossGroup).setName("AccessKey Secret").addText((text) => {
      text.inputEl.type = "password";
      text.inputEl.autocomplete = "new-password";
      text.setPlaceholder("AccessKey Secret").setValue("").onChange((value) => {
        this.state.accessKeySecret = value;
      });
    });

    const content = this.makeSection("database", "备份内容", "决定备份哪些文件，以及每次备份是否另外保存可直接浏览的原始文件文件夹。").body;
    new Setting(content)
      .setName("备份范围")
      .setDesc("“笔记与附件”不包含 .obsidian、.trash、.git 和隐藏文件。")
      .addDropdown((dropdown) => {
        dropdown
          .addOption("notes", "笔记与附件（推荐）")
          .addOption("notes-and-settings", "笔记、附件与安全的 Obsidian 配置")
          .setValue(this.state.profile)
          .onChange((value) => {
            this.state.profile = value === "notes-and-settings" ? "notes-and-settings" : "notes";
          });
      });
    new Setting(content)
      .setName("可读备份文件夹（每次备份的 Markdown 原文）")
      .setDesc("全量备份的文件夹始终保存完整原始文件。选择“仅本次变化”时，增量文件夹只写相对上一恢复点新增或内容修改的 .md/全部文件，删除与重命名以隐藏恢复点清单为准；普通“仅 Markdown”或“全部文件”模式每个时间点都保存完整副本，占用更多空间。")
      .addDropdown((dropdown) => {
        dropdown
          .addOption("markdown", "完整 Markdown 原文（每个时间点复制全部 .md）")
          .addOption("delta-markdown", "仅本次变化的 Markdown（增量只写新增/修改的 .md，推荐省空间）")
          .addOption("all", "完整全部文件（含附件，每个时间点重复保存）")
          .addOption("delta-all", "仅本次变化的全部文件（增量只写新增/修改文件，含附件）")
          .addOption("off", "关闭（只保留校验快照）")
          .setValue(this.state.readableBackups)
          .onChange((value) => {
            this.state.readableBackups =
              value === "all" || value === "delta-all" || value === "off" || value === "delta-markdown"
                ? value
                : "markdown";
          });
      });
    content.createEl("p", {
      cls: "snapvault-form-hint",
      text: "每个时间点文件夹只包含原始笔记，不放清单、状态或其他内部文件；内部校验数据位于点前缀的 .snapvault 目录，插件界面不显示。",
    });

    const rhythm = this.makeSection("clock", "备份节奏", "自动备份只在 Obsidian 桌面端打开时运行；关闭期间不会执行。").body;
    new Setting(rhythm)
      .setName("备份策略")
      .setDesc("可以选择只做全量备份，或在全量备份之间增加定时增量备份。")
      .addDropdown((dropdown) => {
        dropdown
          .addOption("full-only", "仅全量备份")
          .addOption("full-and-incremental", "全量 + 定时增量")
          .setValue(this.state.strategy)
          .onChange((value) => {
            this.state.strategy = value === "full-only" ? "full-only" : "full-and-incremental";
            this.updateScheduleVisibility();
          });
      });

    new Setting(rhythm)
      .setName("全量备份方式")
      .setDesc("两种方式的全量设定相同，都会用于下方的“定时增量”计算。")
      .addDropdown((dropdown) => {
        dropdown
          .addOption("interval", "按周期备份：从第一次启动/启用起，每满间隔执行一次全量")
          .addOption("startup-catchup", "启动后检查：启动时若距上次全量已满间隔，则在延迟时间后执行一次全量")
          .setValue(this.state.fullMode)
          .onChange((value) => {
            this.state.fullMode = value === "startup-catchup" ? "startup-catchup" : "interval";
            this.updateScheduleVisibility();
          });
      });

    const addDuration = (
      host: HTMLElement,
      name: string,
      description: string,
      getValue: () => string,
      setValue: (value: string) => void,
      getUnit: () => TimeUnit,
      setUnit: (value: TimeUnit) => void,
      placeholder = "例如 1",
    ): void => {
      new Setting(host)
        .setName(name)
        .setDesc(description)
        .addText((text) => {
          text.inputEl.type = "number";
          text.inputEl.min = "1";
          text.inputEl.addClass("snapvault-duration-value");
          text.inputEl.setAttribute("aria-label", `${name}数值`);
          text.setPlaceholder(placeholder).setValue(getValue()).onChange((value) => setValue(value));
        })
        .addDropdown((dropdown) => {
          dropdown
            .addOption("minute", "分钟")
            .addOption("hour", "小时")
            .addOption("day", "天")
            .setValue(getUnit())
            .onChange((value) => setUnit(value === "day" ? "day" : value === "hour" ? "hour" : "minute"));
          dropdown.selectEl.addClass("snapvault-duration-unit");
          dropdown.selectEl.setAttribute("aria-label", `${name}单位`);
        });
    };

    this.fullIntervalGroup = rhythm.createDiv({ cls: "snapvault-form-subgroup" });
    addDuration(
      this.fullIntervalGroup,
      "全量备份间隔",
      "以第一次启动/启用计划的时间为基准，每满该间隔执行一次全量备份。例如 2 天。间隔可选分钟、小时或天。",
      () => this.state.fullValue,
      (value) => {
        this.state.fullValue = value;
      },
      () => this.state.fullUnit,
      (unit) => {
        this.state.fullUnit = unit;
      },
    );

    this.startupGroup = rhythm.createDiv({ cls: "snapvault-form-subgroup" });
    addDuration(
      this.startupGroup,
      "全量检查间隔",
      "每次启动后检查：距上次成功全量已满该间隔（全新计划视为已满）才执行。设为 1 天即“判断今日是否执行过全量，没有就补做一次”。",
      () => this.state.fullValue,
      (value) => {
        this.state.fullValue = value;
      },
      () => this.state.fullUnit,
      (unit) => {
        this.state.fullUnit = unit;
      },
    );
    new Setting(this.startupGroup)
      .setName("启动后延迟（秒）")
      .setDesc("若启动时检查到全量备份已到期，则在启动后多少秒启动一次全量备份。例如 10 秒。可填 1–86400。")
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.inputEl.max = "86400";
        text.inputEl.addClass("snapvault-duration-value");
        text.setPlaceholder("例如 10").setValue(this.state.startupDelaySeconds).onChange((value) => {
          this.state.startupDelaySeconds = value;
        });
      });

    this.hybridGroup = rhythm.createDiv({ cls: "snapvault-form-subgroup" });
    addDuration(
      this.hybridGroup,
      "定时增量间隔",
      "每次成功全量后，以该全量时间为基准，每满此间隔执行一次增量备份，直到下一次全量。间隔可选分钟/小时/天，且不能超过全量备份的设定间隔。",
      () => this.state.incrementalValue,
      (value) => {
        this.state.incrementalValue = value;
      },
      () => this.state.incrementalUnit,
      (unit) => {
        this.state.incrementalUnit = unit;
      },
      "例如 30",
    );
    this.hybridGroup.createEl("p", {
      cls: "snapvault-form-hint",
      text: "例如：全量间隔 1 天，定时增量 30 分钟 → 全量完成后每 30 分钟增量一次，直到下一次全量。若填写的定时增量大于全量间隔，保存时会提示错误且不会保存。",
    });

    rhythm.createEl("p", {
      cls: "snapvault-form-hint",
      text: "保存计划只保存设置，不会立即开始备份。周期方式按固定锚点计时；启动后检查方式仅在每次 Obsidian 启动/插件加载后判断，持续运行期间不会自动补做全量。需要现在备份时，请主动点击计划卡片上的“立即备份…”。",
    });

    const retention = this.makeSection("shield-check", "保留与清理", "保留策略以成功恢复点为单位，过期清理只处理属于本计划的数据。").body;
    new Setting(retention)
      .setName("保留天数")
      .setDesc("早于这个天数的恢复点会在后续成功备份清理时先从列表和可读备份文件夹移除；隐藏的校验数据仍受回收宽限期保护。")
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.setValue(this.state.retentionDays).onChange((value) => {
          this.state.retentionDays = value;
        });
      });
    new Setting(retention)
      .setName("至少保留的恢复点数")
      .setDesc("即使早于保留天数，也始终保留最近这么多个成功恢复点。")
      .addText((text) => {
        text.inputEl.type = "number";
        text.inputEl.min = "1";
        text.setValue(this.state.minPoints).onChange((value) => {
          this.state.minPoints = value;
        });
      });
    retention.createDiv({
      cls: "snapvault-retention-hint",
      text: "到期不等于立刻释放磁盘空间：默认还要经过 7 天回收宽限和 7 天 GC 宽限，只有后续成功备份（或手动“立即清理已过期备份”）才会真正删除隐藏的唯一数据对象。该按钮只处理已过期且不受最少保留数保护的恢复点；受保护的最新恢复点及其共享对象继续保留。上述规则对本地目录与云厂商对象存储同样适用。",
    });

    const warning = contentEl.createDiv({ cls: "snapvault-modal-warning" });
    setIcon(warning.createSpan({ cls: "snapvault-warning-icon" }), "triangle-alert");
    warning.createSpan({
      text: "安全提示：1.0 的云备份不是端到端加密。拥有 OSS Bucket 权限的人可以看到备份内容与文件路径。插件免费且不提供任何付费功能。",
    });

    const footer = contentEl.createDiv({ cls: "snapvault-modal-footer" });
    this.statusEl = footer.createDiv({ cls: "snapvault-modal-status" });
    const buttonRow = footer.createDiv({ cls: "snapvault-modal-buttons" });
    const testButton = buttonRow.createEl("button", { text: "测试连接", cls: "snapvault-btn is-secondary" });
    const cancelButton = buttonRow.createEl("button", { text: "取消", cls: "snapvault-btn is-ghost" });
    const saveButton = buttonRow.createEl("button", { text: "确认保存", cls: "snapvault-btn is-primary" });
    this.buttons = [testButton, cancelButton, saveButton];
    testButton.addEventListener("click", () => void this.testConnection());
    cancelButton.addEventListener("click", () => this.close());
    saveButton.addEventListener("click", () => void this.save());
    this.updateTargetVisibility();
    this.updateScheduleVisibility();
    localizeDom(this.contentEl);
    localizeDom(this.titleEl);
  }

  private updateTargetVisibility(): void {
    this.localGroup.toggleClass("is-collapsed", this.state.kind !== "local");
    this.ossGroup.toggleClass("is-collapsed", this.state.kind !== "oss");
  }

  private updateScheduleVisibility(): void {
    this.hybridGroup.toggleClass("is-collapsed", this.state.strategy !== "full-and-incremental");
    this.fullIntervalGroup.toggleClass("is-collapsed", this.state.fullMode !== "interval");
    this.startupGroup.toggleClass("is-collapsed", this.state.fullMode !== "startup-catchup");
  }

  private setStatus(text: string, tone: "info" | "ok" | "error"): void {
    this.statusEl.setText(localizeText(text));
    this.statusEl.removeClass("is-ok", "is-error", "is-info");
    this.statusEl.addClass(tone === "ok" ? "is-ok" : tone === "error" ? "is-error" : "is-info");
  }

  private setBusy(busy: boolean): void {
    for (const button of this.buttons) button.disabled = busy;
  }

  private targetFromForm(): TargetConfig {
    if (this.state.kind === "local") return { kind: "local", path: this.state.localPath.trim() };
    return {
      kind: "oss",
      ...(this.state.provider === "s3" ? { provider: "s3" as const } : {}),
      region: this.state.region.trim(),
      bucket: this.state.bucket.trim(),
      prefix: this.state.prefix.trim(),
      ...(this.state.endpoint.trim() ? { endpoint: this.state.endpoint.trim() } : {}),
    };
  }

  private filledCredential(): OssCredential | undefined {
    const id = this.state.accessKeyId.trim();
    const secret = this.state.accessKeySecret;
    if (!id && !secret) return undefined;
    if (!id || !secret) {
      throw new SnapVaultError("CREDENTIALS_MISSING", "AccessKey ID 和 AccessKey Secret 需要同时填写，或同时留空沿用已保存凭据。");
    }
    return { accessKeyId: id, accessKeySecret: secret };
  }

  private planFromForm(): BackupPlan {
    const now = new Date().toISOString();
    const target = validateTargetConfig(this.targetFromForm());
    const retention: RetentionConfig = {
      days: Number(this.state.retentionDays),
      minPoints: Number(this.state.minPoints),
      graceDays: this.existing?.retention.graceDays ?? DEFAULT_RETENTION.graceDays,
    };
    const base: BackupPlan = {
      id: this.existing?.id ?? derivePlanId(),
      name: this.state.name,
      enabled: this.state.enabled,
      target,
      profile: this.state.profile,
      readableBackups: this.state.readableBackups,
      schedule: {
        strategy: this.state.strategy,
        fullMode: this.state.fullMode,
        fullEvery: { value: Number(this.state.fullValue), unit: this.state.fullUnit },
        startupDelaySeconds: Number(this.state.startupDelaySeconds),
        ...(this.state.strategy === "full-and-incremental"
          ? { incrementalEvery: { value: Number(this.state.incrementalValue), unit: this.state.incrementalUnit } }
          : {}),
      },
      retention,
      createdAt: this.existing?.createdAt ?? now,
      updatedAt: now,
    };
    return validateBackupPlan(base);
  }

  private async testConnection(): Promise<void> {
    this.setBusy(true);
    this.setStatus("正在测试连接、写入和读回…", "info");
    try {
      const config = validateTargetConfig(this.targetFromForm());
      let credential: OssCredential | null | undefined;
      if (config.kind === "oss") {
        credential = this.filledCredential();
        if (!credential && this.existing?.target.kind === "oss") {
          credential = this.plugin.getOssCredential(this.existing.id);
        }
        if (!credential) throw new SnapVaultError("CREDENTIALS_MISSING", "请填写 OSS AccessKey ID 和 AccessKey Secret。");
      }
      const target = this.plugin.buildTargetForConfig(config, credential);
      await target.testConnection();
      this.setStatus(tr(`连接成功：${target.description}`, `Connection successful: ${target.description}`), "ok");
    } catch (error) {
      this.setStatus(describeError(error), "error");
    } finally {
      this.setBusy(false);
    }
  }

  private async save(): Promise<void> {
    this.setBusy(true);
    this.setStatus("正在保存…", "info");
    try {
      const plan = this.planFromForm();
      // Validate target placement before storing credentials or settings.
      if (plan.target.kind === "local") this.plugin.buildTargetForConfig(plan.target);
      const credential = plan.target.kind === "oss" ? this.filledCredential() : undefined;
      const wasNew = !this.existing;
      const savedPlan = await this.plugin.savePlan(plan, credential);
      new Notice(
        tr(
          "SnapVault：备份计划已保存。本次不会立即备份；需要时请点击计划卡片上的“立即备份…”。",
          "SnapVault: Backup plan saved. No backup has started; use “Back up now…” on the plan card when you need one.",
        ),
        7000,
      );
      this.close();
      this.onSaved(savedPlan, wasNew);
    } catch (error) {
      this.setStatus(describeError(error), "error");
    } finally {
      this.setBusy(false);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
