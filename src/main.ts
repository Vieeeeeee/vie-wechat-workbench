import { debounce, Notice, Plugin, TFile, type WorkspaceLeaf } from "obsidian";
import { clearImageCache } from "./images";
import { currentNote, META_KEYS, type Metadata } from "./note";
import { sanitizeOptions, sanitizePreview, type Platform, type PreviewSettings, type RenderOptions } from "./settings";
import { WorkbenchSettingTab } from "./settings-tab";
import { THEMES } from "./themes";
import { VIEW_TYPE, WorkbenchView } from "./view";

interface SavedData {
  options?: Partial<RenderOptions>;
  previewSettings?: Partial<PreviewSettings>;
  metadataDrafts?: Record<string, unknown>;
  xMetadataDrafts?: Record<string, unknown>;
}

export default class WorkbenchPlugin extends Plugin {
  options: RenderOptions = sanitizeOptions();
  previewSettings: PreviewSettings = sanitizePreview();
  /** 按平台、笔记路径暂存的标题、作者、摘要、封面。 */
  drafts: Record<Platform, Record<string, Partial<Metadata>>> = { wechat: {}, x: {} };
  private saveQueue: Promise<void> = Promise.resolve();
  /** 连续输入时合并写盘。 */
  readonly saveSoon = debounce(() => this.attempt("保存设置", () => this.save()), 500, true);

  async onload(): Promise<void> {
    const saved = ((await this.loadData()) ?? {}) as SavedData;
    this.options = sanitizeOptions(saved.options);
    this.previewSettings = sanitizePreview(saved.previewSettings);
    this.drafts = { wechat: cleanDrafts(saved.metadataDrafts), x: cleanDrafts(saved.xMetadataDrafts) };

    this.registerView(VIEW_TYPE, (leaf) => new WorkbenchView(leaf, this));
    this.addSettingTab(new WorkbenchSettingTab(this.app, this));
    const open = () => this.attempt("打开工作台", async () => void (await this.open()));
    this.addRibbonIcon("newspaper", "公众号工作台", open);
    this.addCommand({ id: "open", name: "打开工作台", callback: open });
    this.addCommand({
      id: "copy-body",
      name: "复制公众号正文图文",
      callback: () =>
        this.attempt("复制正文", async () => {
          const view = await this.open();
          await view.setPlatform("wechat");
          await view.copyRich();
          new Notice("正文图文已复制，可以去微信粘贴了");
        }),
    });
    this.addCommand({
      id: "copy-x",
      name: "复制 X 长文正文",
      callback: () =>
        this.attempt("复制 X 长文", async () => {
          const view = await this.open();
          await view.setPlatform("x");
          await view.copyRich();
          new Notice("X 长文正文已复制，图片请在工作台里逐张复制");
        }),
    });
    for (const theme of THEMES) {
      this.addCommand({
        id: "convert-" + theme.id,
        name: "一键排版 · " + theme.name,
        callback: () => this.attempt("排版", async () => {
          const view = await this.open();
          await view.setPlatform("wechat");
          await view.selectTheme(theme.id);
        }),
      });
    }

    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (!(file instanceof TFile)) return;
      for (const drafts of Object.values(this.drafts)) {
        const draft = drafts[oldPath];
        if (!draft) continue;
        delete drafts[oldPath];
        drafts[file.path] = draft;
        this.saveSoon();
      }
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => {
      for (const drafts of Object.values(this.drafts)) {
        if (!drafts[file.path]) continue;
        delete drafts[file.path];
        this.saveSoon();
      }
    }));
  }

  onunload(): void {
    this.saveSoon.run();
    clearImageCache();
  }

  attempt(action: string, work: () => Promise<void>): void {
    work().catch((error: unknown) => {
      console.error(`[公众号工作台] ${action}失败`, error);
      new Notice(`${action}失败：${error instanceof Error ? error.message : String(error)}`);
    });
  }

  views(): WorkbenchView[] {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE).map((leaf) => leaf.view).filter((view) => view instanceof WorkbenchView);
  }

  async open(): Promise<WorkbenchView> {
    const file = currentNote(this.app);
    const leaf: WorkspaceLeaf = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0] ?? this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await this.app.workspace.revealLeaf(leaf);
    if (!(leaf.view instanceof WorkbenchView)) throw new Error("工作台窗口没有加载出来，请重试");
    if (file && leaf.view.snapshot?.notePath !== file.path) await leaf.view.loadFile(file);
    return leaf.view;
  }

  async refreshViews(renderBody = false): Promise<void> {
    for (const view of this.views()) {
      view.syncPreferences();
      if (renderBody) await view.render();
    }
  }

  async save(): Promise<void> {
    const data = structuredClone({ options: this.options, previewSettings: this.previewSettings, metadataDrafts: this.drafts.wechat, xMetadataDrafts: this.drafts.x });
    this.saveQueue = this.saveQueue.catch(() => undefined).then(() => this.saveData(data));
    await this.saveQueue;
  }
}

function cleanDrafts(saved: Record<string, unknown> | undefined): Record<string, Partial<Metadata>> {
  const drafts: Record<string, Partial<Metadata>> = {};
  for (const [path, value] of Object.entries(saved ?? {})) {
    if (!value || typeof value !== "object") continue;
    const clean: Partial<Metadata> = {};
    for (const key of META_KEYS) {
      const item = (value as Record<string, unknown>)[key];
      if (typeof item === "string") clean[key] = item;
    }
    if (Object.keys(clean).length) drafts[path] = clean;
  }
  return drafts;
}
