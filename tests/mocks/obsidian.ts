/** Tiny host double for runtime tests; not part of the shipped bundle. */

export class Notice {
  static messages: Array<{ message: string; timeout?: number }> = [];
  constructor(message: string, timeout?: number) {
    Notice.messages.push({ message, timeout });
  }
}

export class FileSystemAdapter {
  private base = "";
  getBasePath(): string {
    return this.base;
  }
  setBasePath(value: string): void {
    this.base = value;
  }
}

export class Plugin {
  app: unknown;
  manifest: unknown;
  constructor(app: unknown, manifest: unknown) {
    this.app = app;
    this.manifest = manifest;
  }
  async loadData(): Promise<unknown> {
    return null;
  }
  async saveData(_data: unknown): Promise<void> {
    // overridden in tests
  }
  addSettingTab(_tab: unknown): void {}
  addCommand(_command: unknown): void {}
  addRibbonIcon(_icon: string, _title: string, _callback: () => void): { remove(): void } {
    return { remove(): void {} };
  }
}

export class PluginSettingTab {
  app: unknown;
  plugin: unknown;
  containerEl: unknown;
  constructor(app: unknown, plugin: unknown) {
    this.app = app;
    this.plugin = plugin;
  }
  display(): void {}
  hide(): void {}
}

export class Modal {
  app: unknown;
  constructor(app: unknown) {
    this.app = app;
  }
}

export class Setting {}

export function setIcon(_parent: unknown, _icon: string): void {}

export function addIcon(_name: string, _svgContent: string): void {}

export async function requestUrl(): Promise<never> {
  throw new Error("Network is not available in this host double");
}
