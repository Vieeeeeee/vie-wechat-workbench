import { FileSystemAdapter, FuzzySuggestModal, ItemView, normalizePath, Platform as Device, TFile, type App, type WorkspaceLeaf } from "obsidian";
import { buildBody, copyImage, copyPlain, copyRich, richPayload, xPayload, type RichPayload } from "./clipboard";
import { loadImage, parseImageLink, type ImageAsset } from "./images";
import type WorkbenchPlugin from "./main";
import { captureNote, currentNote, META_KEYS, safeFileName, type MetaKey, type Metadata, type NoteSnapshot } from "./note";
import { renderNote, type Article } from "./render";
import { PHONES, readerMetrics, sanitizeOptions, type Platform, type SectionKey } from "./settings";
import { THEMES, themeById, withTheme } from "./themes";

export const VIEW_TYPE = "vie-wechat-workbench";

type ActionKind = "body" | "meta" | "other";
type Field = HTMLInputElement | HTMLTextAreaElement;

const FIELDS: { key: MetaKey; label: string; limit?: number }[] = [
  { key: "title", label: "标题", limit: 64 },
  { key: "author", label: "作者", limit: 16 },
  { key: "digest", label: "摘要", limit: 120 },
  { key: "cover", label: "封面" },
];

class CoverPicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private readonly picked: (file: TFile) => void) {
    super(app);
    this.setPlaceholder("选择仓库中的图片作为封面");
  }
  getItems(): TFile[] {
    return this.app.vault.getFiles().filter((f) => /^(png|jpe?g|webp)$/i.test(f.extension)).sort((a, b) => b.stat.mtime - a.stat.mtime);
  }
  getItemText(file: TFile): string {
    return file.path;
  }
  onChooseItem(file: TFile): void {
    this.picked(file);
  }
}

export class WorkbenchView extends ItemView {
  snapshot?: NoteSnapshot;
  article?: Article;
  rendering = false;
  private assets = new Map<string, ImageAsset>();
  /** 每次内容或样式变化加一；只有最新一次渲染的结果可以复制。 */
  private generation = 0;
  private readyGeneration = -1;
  private sourceSequence = 0;
  private coverSequence = 0;
  private busy = false;
  private closed = false;
  private previewDark = false;
  private refreshTimer = 0;

  private readonly actions = new Map<HTMLButtonElement, { kind: ActionKind; key?: MetaKey; label: string }>();
  private readonly fields = {} as Record<MetaKey, Field>;
  private readonly counters = new Map<MetaKey, () => void>();
  private themeButtons: HTMLButtonElement[] = [];
  private deviceButtons: HTMLButtonElement[] = [];
  private readingButtons: HTMLButtonElement[] = [];
  private platformButtons: HTMLButtonElement[] = [];
  private navTitle!: HTMLElement;
  private imageBar!: HTMLElement;
  private optionInputs: HTMLInputElement[] = [];
  private themeDescription!: HTMLElement;
  private appearanceSelect!: HTMLSelectElement;
  private widthSelect!: HTMLSelectElement;
  private zoomSelect!: HTMLSelectElement;
  private accountInput!: HTMLInputElement;
  private grid!: HTMLElement;
  private controls!: HTMLElement;
  private controlsToggle!: HTMLButtonElement;
  private source!: HTMLElement;
  private coverArea!: HTMLElement;
  private warnings!: HTMLElement;
  private status!: HTMLElement;
  private stats!: HTMLElement;
  private viewport!: HTMLElement;
  private shell!: HTMLElement;
  private screen!: HTMLElement;
  private readerTitle!: HTMLElement;
  private readerAuthor!: HTMLElement;
  private readerAccount!: HTMLElement;
  private readerWidth!: HTMLElement;
  private paper!: HTMLElement;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: WorkbenchPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE;
  }
  getDisplayText(): string {
    return "公众号工作台";
  }
  getIcon(): string {
    return "newspaper";
  }

  async onOpen(): Promise<void> {
    this.closed = false;
    const el = this.contentEl;
    el.empty();
    el.addClass("vie-mp");
    this.actions.clear();
    this.counters.clear();
    this.themeButtons = [];

    this.buildTop(el);
    this.grid = el.createDiv("vie-mp-grid");
    this.controls = this.grid.createDiv({ cls: "vie-mp-controls", attr: { role: "region", "aria-label": "排版设置", tabindex: "0" } });
    const area = this.grid.createDiv("vie-mp-paper-area");
    this.buildTemplates();
    this.buildTypography();
    this.buildAppearance();
    this.buildMetadata();
    this.buildPreviewOptions();
    this.buildToolbar(area);
    this.imageBar = area.createDiv("vie-mp-x-images");
    this.warnings = area.createDiv("vie-mp-warnings");
    this.buildReader(area);
    this.status = area.createDiv({ cls: "vie-mp-status", attr: { role: "status", "aria-live": "polite", "aria-atomic": "true" } });

    const resize = new ResizeObserver(() => this.updateReaderLayout());
    resize.observe(this.viewport);
    this.register(() => resize.disconnect());
    this.registerEvent(this.app.workspace.on("file-open", (file) => {
      if (file?.extension === "md" && !this.busy && file.path !== this.snapshot?.notePath) void this.loadFile(file);
    }));
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof TFile && file.path === this.snapshot?.notePath) this.queueRefresh(file);
    }));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      if (file instanceof TFile && oldPath === this.snapshot?.notePath) this.queueRefresh(file);
    }));

    this.syncPreferences();
    this.syncActions();
    await this.loadCurrent();
  }

  async onClose(): Promise<void> {
    this.closed = true;
    this.generation++;
    this.sourceSequence++;
    this.coverSequence++;
    window.clearTimeout(this.refreshTimer);
    this.contentEl.empty();
  }

  // ---- 界面 ----

  private buildTop(el: HTMLElement): void {
    const top = el.createDiv("vie-mp-top");
    top.createEl("h2", { text: "公众号工作台" });
    this.platformButtons = this.makeToggle(top, [["公众号", "wechat"], ["X 长文", "x"]], (value) => void this.setPlatform(value === "x" ? "x" : "wechat"));
    this.source = top.createDiv("vie-mp-source");
    const actions = top.createDiv("vie-mp-actions");
    this.makeAction(actions, "同步笔记", "other", () => this.loadCurrent());
    this.controlsToggle = actions.createEl("button");
    this.controlsToggle.addEventListener("click", () => {
      this.plugin.previewSettings.controlsHidden = !this.plugin.previewSettings.controlsHidden;
      this.applyControlsVisibility();
      this.plugin.saveSoon();
    });
  }

  private section(key: SectionKey, title: string, cls = ""): HTMLDetailsElement {
    const group = this.controls.createEl("details", { cls: ("vie-mp-section " + cls).trim() });
    group.createEl("summary", { text: title });
    group.open = this.plugin.previewSettings.sections[key];
    group.addEventListener("toggle", () => {
      if (this.closed || this.plugin.previewSettings.sections[key] === group.open) return;
      this.plugin.previewSettings.sections[key] = group.open;
      this.plugin.saveSoon();
    });
    return group;
  }

  private buildTemplates(): void {
    const group = this.section("templates", "排版样式", "is-wechat-only");
    const cards = group.createDiv({ cls: "vie-mp-theme-grid", attr: { role: "group", "aria-label": "排版模板" } });
    for (const theme of THEMES) {
      const card = cards.createEl("button", { cls: "vie-mp-theme-card", attr: { "data-theme": theme.id, "aria-label": theme.name + "：" + theme.description } });
      card.style.setProperty("--theme-accent", theme.color);
      card.createSpan({ cls: "vie-mp-theme-dot", attr: { "aria-hidden": "true" } });
      card.createEl("strong", { text: theme.name });
      card.createSpan({ cls: "vie-mp-theme-check", text: "✓", attr: { "aria-hidden": "true" } });
      card.addEventListener("click", () => void this.selectTheme(theme.id));
      this.themeButtons.push(card);
    }
    this.themeDescription = group.createEl("p", { cls: "vie-mp-help" });
  }

  private buildTypography(): void {
    const group = this.section("typography", "字号与间距", "is-wechat-only");
    const row = group.createDiv("vie-mp-option-grid");
    const color = row.createEl("label", { text: "点色" }).createEl("input", { type: "color" });
    const font = row.createEl("label", { text: "字号" }).createEl("input", { type: "number", attr: { min: "12", max: "24" } });
    const line = row.createEl("label", { text: "行距" }).createEl("input", { type: "number", attr: { min: "1.3", max: "2.5", step: "0.05" } });
    this.optionInputs = [color, font, line];
    for (const input of this.optionInputs) {
      input.addEventListener("change", () => {
        this.plugin.options = sanitizeOptions({ ...this.plugin.options, color: color.value, fontSize: Number(font.value), lineHeight: Number(line.value) });
        this.applyOptions();
      });
    }
    this.makeAction(group, "恢复本款默认", "other", async () => {
      this.plugin.options = withTheme(this.plugin.options, this.plugin.options.theme);
      this.plugin.saveSoon();
      this.syncThemeControls();
      await this.render();
    });
  }

  private buildAppearance(): void {
    const group = this.section("appearance", "阅读配色", "is-wechat-only");
    this.appearanceSelect = group.createEl("select", { attr: { "aria-label": "文章配色" } });
    this.appearanceSelect.createEl("option", { value: "adaptive", text: "明暗自适应 · 推荐" });
    this.appearanceSelect.createEl("option", { value: "fixed", text: "固定浅色底" });
    this.appearanceSelect.addEventListener("change", () => {
      this.plugin.options.appearance = this.appearanceSelect.value === "fixed" ? "fixed" : "adaptive";
      this.applyOptions();
    });
    group.createEl("p", { cls: "vie-mp-help", text: "自适应会跟随微信的文字颜色，只有章节和细线保留点色。" });
  }

  private buildMetadata(): void {
    const group = this.section("metadata", "文章信息");
    for (const { key, label, limit } of FIELDS) {
      const wrap = group.createDiv({ cls: "vie-mp-field", attr: { "data-field": key } });
      const row = wrap.createDiv("vie-mp-field-label");
      const id = "vie-mp-" + key;
      row.createEl("label", { text: label, attr: { for: id } });
      if (limit) {
        const count = row.createSpan("vie-mp-field-count");
        this.counters.set(key, () => {
          const length = Array.from(this.fields[key].value).length;
          const x = this.platform === "x";
          count.setText(x ? `${length} 字` : `${length} / ${limit}`);
          count.toggleClass("is-over", !x && length > limit);
        });
      }
      const buttons = row.createDiv("vie-mp-field-actions");
      if (key === "cover") {
        this.makeAction(buttons, "选择封面", "other", async () => this.pickCover());
        this.makeAction(buttons, "复制路径", "meta", () => this.copyCoverPath(), key);
      } else this.makeAction(buttons, "复制" + label, "meta", () => this.copyMeta(key, label), key);
      const input: Field = key === "digest" ? wrap.createEl("textarea") : wrap.createEl("input", { type: "text" });
      input.id = id;
      this.fields[key] = input;
      if (key === "cover") {
        input.placeholder = "仓库里的图片路径";
        this.coverArea = wrap.createDiv("vie-mp-cover-area");
      }
      input.addEventListener("input", () => this.metadataEdited(key));
    }
    this.makeAction(group, "从笔记恢复信息", "other", async () => {
      const path = this.snapshot?.notePath;
      const file = path ? this.app.vault.getFileByPath(path) : null;
      if (!path || !file) return;
      delete this.plugin.drafts[this.platform][path];
      this.plugin.saveSoon();
      await this.loadFile(file);
    }).addClass("vie-mp-restore");
    group.createEl("p", { cls: "vie-mp-help", text: "逐项复制到对应栏位，封面单独上传。在这里修改不会改动笔记。" });
  }

  private pickCover(): void {
    new CoverPicker(this.app, (file) => {
      this.fields.cover.value = file.path;
      this.metadataEdited("cover");
    }).open();
  }

  private buildPreviewOptions(): void {
    const group = this.section("preview", "预览设置");
    const width = group.createEl("label", { cls: "vie-mp-field" });
    width.createDiv({ cls: "vie-mp-field-label", text: "手机宽度" });
    this.widthSelect = width.createEl("select");
    for (const n of Object.keys(PHONES)) this.widthSelect.createEl("option", { value: n, text: n + " px" });
    this.widthSelect.addEventListener("change", () => {
      this.plugin.previewSettings.phoneWidth = Number(this.widthSelect.value);
      this.previewChanged();
    });
    const account = group.createEl("label", { cls: "vie-mp-field is-wechat-only" });
    account.createDiv({ cls: "vie-mp-field-label", text: "公众号名称，仅预览" });
    this.accountInput = account.createEl("input", { type: "text", placeholder: "公众号名称" });
    this.accountInput.addEventListener("input", () => {
      this.plugin.previewSettings.accountName = this.accountInput.value.slice(0, 40);
      this.updateReaderMetadata();
      this.plugin.saveSoon();
    });
    group.createEl("p", { cls: "vie-mp-help", text: "预览是本地模拟，实际显示以平台为准。" });
  }

  private buildToolbar(area: HTMLElement): void {
    const toolbar = area.createDiv("vie-mp-toolbar");
    this.stats = createSpan("vie-mp-stats");
    const tools = toolbar.createDiv("vie-mp-actions");
    tools.append(this.stats);
    this.makeAction(tools, "复制正文", "body", () => this.copyRich()).addClass("mod-cta");
    const more = tools.createEl("details", { cls: "vie-mp-more" });
    more.createEl("summary", { text: "更多" });
    const menu = more.createDiv("vie-mp-menu");
    this.makeAction(menu, "复制正文排版 · 不含图片", "body", () => this.copyText());
    this.makeAction(menu, "导出正文 HTML", "body", () => this.exportHTML());
    const doc = this.containerEl.ownerDocument;
    this.registerDomEvent(doc, "pointerdown", (event) => {
      if (!more.contains(event.target as Node)) more.open = false;
    });
    this.registerDomEvent(doc, "keydown", (event) => {
      if (event.key === "Escape") more.open = false;
    });

    const options = createDiv("vie-mp-preview-top");
    toolbar.prepend(options);
    this.deviceButtons = this.makeToggle(options, [["手机", "phone"], ["桌面", "desktop"]], (value) => {
      this.plugin.previewSettings.device = value === "desktop" ? "desktop" : "phone";
      this.previewChanged();
    });
    this.readerWidth = options.createSpan("vie-mp-reader-width");
    this.zoomSelect = options.createEl("select", { attr: { "aria-label": "预览缩放" } });
    this.zoomSelect.createEl("option", { value: "fit", text: "适应窗口" });
    this.zoomSelect.createEl("option", { value: "actual", text: "100% 实际尺寸" });
    this.zoomSelect.addEventListener("change", () => {
      this.plugin.previewSettings.zoom = this.zoomSelect.value === "actual" ? "actual" : "fit";
      this.previewChanged();
    });
    this.readingButtons = this.makeToggle(options, [["明亮", "light"], ["暗色", "dark"]], (value) => {
      this.previewDark = value === "dark";
      this.updatePreviewSurface();
    });
  }

  private buildReader(area: HTMLElement): void {
    this.viewport = area.createDiv("vie-mp-reader-viewport");
    this.shell = this.viewport.createDiv("vie-mp-reader-device");
    const statusbar = this.shell.createDiv({ cls: "vie-mp-phone-status", attr: { "aria-hidden": "true" } });
    statusbar.createSpan({ text: "9:41" });
    statusbar.createSpan("vie-mp-phone-island");
    statusbar.createSpan({ text: "▮▮  ▰" });
    const nav = this.shell.createDiv({ cls: "vie-mp-wechat-nav", attr: { "aria-hidden": "true" } });
    nav.createSpan({ text: "‹" });
    this.navTitle = nav.createSpan();
    nav.createSpan({ text: "···" });
    this.screen = this.shell.createDiv({ cls: "vie-mp-reader-screen", attr: { role: "region", "aria-label": "文章阅读区", tabindex: "0" } });
    const content = this.screen.createDiv("vie-mp-reader-content");
    const header = content.createDiv("vie-mp-reader-header");
    this.readerTitle = header.createEl("h1");
    const byline = header.createDiv("vie-mp-reader-byline");
    this.readerAuthor = byline.createSpan();
    this.readerAccount = byline.createSpan("vie-mp-reader-account");
    header.createEl("p", { cls: "vie-mp-reader-preview-label", text: "本地预览 · 未发布" });
    this.paper = content.createDiv("vie-mp-paper");
    const footer = content.createDiv({ cls: "vie-mp-reader-footer", attr: { "aria-hidden": "true" } });
    for (const text of ["赞", "分享", "推荐", "写留言"]) footer.createSpan({ text });
    this.shell.createDiv("vie-mp-phone-home");
  }

  private makeToggle(parent: HTMLElement, items: [string, string][], picked: (value: string) => void): HTMLButtonElement[] {
    const group = parent.createDiv({ cls: "vie-mp-toggle", attr: { role: "group" } });
    return items.map(([text, value]) => {
      const button = group.createEl("button", { text, attr: { "data-value": value } });
      button.addEventListener("click", () => picked(value));
      return button;
    });
  }

  private makeAction(parent: HTMLElement, label: string, kind: ActionKind, work: () => Promise<string | void>, key?: MetaKey): HTMLButtonElement {
    const button = parent.createEl("button", { text: label });
    this.actions.set(button, { kind, key, label });
    button.addEventListener("click", () => void this.runAction(button, label, work));
    return button;
  }

  /** 执行按钮动作：防重复点击，并把结果短暂显示在按钮上。 */
  private async runAction(button: HTMLButtonElement, label: string, work: () => Promise<string | void>): Promise<void> {
    if (this.busy || button.disabled) return;
    button.closest("details.vie-mp-more")?.removeAttribute("open");
    this.busy = true;
    button.dataset.state = "busy";
    button.setText("处理中…");
    this.syncActions();
    let text = "已完成 ✓";
    let state = "success";
    try {
      text = (await work()) || text;
    } catch (error) {
      this.showError(error);
      text = "未完成 · 可重试";
      state = "error";
    }
    this.busy = false;
    if (this.closed) return;
    button.dataset.state = state;
    button.setText(text);
    this.syncActions();
    window.setTimeout(() => {
      if (button.textContent !== text) return;
      button.setText(label);
      delete button.dataset.state;
    }, state === "error" ? 2400 : 1800);
  }

  // ---- 状态同步 ----

  private get platform(): Platform {
    return this.plugin.previewSettings.platform;
  }

  /** 切换公众号版与 X 长文版，内容来自同一篇笔记。 */
  async setPlatform(platform: Platform): Promise<void> {
    if (platform === this.platform) return;
    this.plugin.previewSettings.platform = platform;
    this.plugin.saveSoon();
    this.syncPlatform();
    const file = this.snapshot ? this.app.vault.getFileByPath(this.snapshot.notePath) : null;
    if (file) await this.loadFile(file);
  }

  private syncPlatform(): void {
    this.contentEl.dataset.platform = this.platform;
    this.navTitle.setText(this.platform === "x" ? "X · 长文预览" : "微信 · 阅读预览");
    for (const button of this.platformButtons) button.setAttribute("aria-pressed", String(button.dataset.value === this.platform));
  }

  /** X 版逐张复制图片的按钮，复制过的会打勾。 */
  private renderImageBar(ids: string[]): void {
    this.imageBar.empty();
    if (this.platform !== "x" || !ids.length) return;
    this.imageBar.createEl("p", { text: "逐张复制图片，到 X 里选中对应的【图 n】粘贴" });
    const row = this.imageBar.createDiv();
    ids.forEach((id, i) => {
      const button = row.createEl("button", { text: `图 ${i + 1}`, attr: { "aria-label": `复制图 ${i + 1}：${id}` } });
      button.addEventListener("click", () => {
        const asset = this.assets.get(id);
        if (!asset) return;
        copyImage(this.contentEl.win, asset).then(
          () => {
            button.setText(`图 ${i + 1} ✓`);
            button.dataset.state = "success";
            this.showStatus(`图 ${i + 1} 已复制。到 X 里选中【图 ${i + 1}】，直接粘贴。`);
          },
          (error: unknown) => this.showError(error),
        );
      });
    });
  }

  private isReady(): boolean {
    return !!this.article && !this.rendering && this.readyGeneration === this.generation && !this.article.warnings.length;
  }

  private syncActions(): void {
    const ready = this.isReady();
    for (const [button, { kind, key, label }] of this.actions) {
      const empty = kind === "meta" && !!key && !this.fields[key].value.trim();
      const blocked = kind === "body" && !ready;
      button.disabled = this.busy || blocked || empty;
      button.title = this.busy ? "正在处理，请稍候" : blocked ? "正文还没准备好，或有提示需要先处理" : empty ? "该字段为空" : label;
    }
  }

  private syncThemeControls(): void {
    const { options } = this.plugin;
    const theme = themeById(options.theme);
    [options.color, options.fontSize, options.lineHeight].forEach((value, i) => (this.optionInputs[i]!.value = String(value)));
    for (const button of this.themeButtons) button.setAttribute("aria-pressed", String(button.dataset.theme === theme.id));
    this.themeDescription.setText(theme.description);
    this.appearanceSelect.value = options.appearance;
  }

  syncPreferences(): void {
    const { previewSettings } = this.plugin;
    this.syncPlatform();
    this.syncThemeControls();
    this.zoomSelect.value = previewSettings.zoom;
    this.widthSelect.value = String(previewSettings.phoneWidth);
    if (this.accountInput.value !== previewSettings.accountName) this.accountInput.value = previewSettings.accountName;
    this.updateReaderMetadata();
    this.applyControlsVisibility();
  }

  private applyControlsVisibility(): void {
    const hidden = this.plugin.previewSettings.controlsHidden;
    this.controls.hidden = hidden;
    this.grid.toggleClass("is-controls-hidden", hidden);
    this.controlsToggle.setText(hidden ? "展开设置" : "收起设置");
    this.controlsToggle.setAttribute("aria-expanded", String(!hidden));
    this.updateReaderLayout();
  }

  private previewChanged(): void {
    this.updateReaderLayout();
    this.plugin.saveSoon();
  }

  private updateReaderMetadata(): void {
    this.readerTitle.setText(this.fields.title.value || "文章标题");
    this.readerAuthor.setText(this.fields.author.value);
    this.readerAuthor.hidden = !this.fields.author.value;
    this.readerAccount.setText(this.plugin.previewSettings.accountName || "公众号名称");
  }

  private updateReaderLayout(): void {
    if (this.closed) return;
    const settings = this.plugin.previewSettings;
    const { width, height, scale, bodyWidth } = readerMetrics(settings, this.viewport.clientWidth, this.viewport.clientHeight);
    this.shell.dataset.device = settings.device;
    this.shell.setCssProps({ "--phone-screen-width": settings.phoneWidth + "px" });
    this.shell.setCssStyles({ width: width + "px", height: height + "px", zoom: String(scale) });
    this.zoomSelect.title = `显示比例 ${Math.round(scale * 100)}% · 不改变正文排版`;
    const phone = settings.device === "phone";
    this.readerWidth.setText(phone ? `${settings.phoneWidth} × ${height - 12}` : "正文 677px");
    this.readerWidth.title = `正文宽 ${bodyWidth}px`;
    for (const button of this.deviceButtons) button.setAttribute("aria-pressed", String(button.dataset.value === settings.device));
    this.updatePreviewSurface();
  }

  private updatePreviewSurface(): void {
    const theme = themeById(this.plugin.options.theme);
    const adaptive = this.platform === "x" || this.plugin.options.appearance !== "fixed";
    const dark = adaptive && this.previewDark;
    this.shell.dataset.dark = String(this.previewDark);
    this.screen.setCssStyles({
      backgroundColor: dark ? "#1c1c1e" : adaptive ? "#fff" : theme.background,
      color: dark ? "#e5e5e7" : adaptive ? "#303030" : theme.ink,
      colorScheme: dark ? "dark" : "light",
    });
    for (const button of this.readingButtons) button.setAttribute("aria-pressed", String((button.dataset.value === "dark") === this.previewDark));
  }

  private showStatus(text: string): void {
    delete this.status.dataset.state;
    this.status.setText(text);
  }

  private showError(error: unknown): void {
    this.status.dataset.state = "error";
    this.status.setText(error instanceof Error ? error.message : String(error));
  }

  // ---- 内容 ----

  getMeta(): Metadata {
    return Object.fromEntries(META_KEYS.map((key) => [key, this.fields[key].value])) as Metadata;
  }

  private metadataEdited(key: MetaKey): void {
    const path = this.snapshot?.notePath;
    if (path) {
      const drafts = this.plugin.drafts[this.platform];
      drafts[path] = { ...drafts[path], [key]: this.fields[key].value };
      this.plugin.saveSoon();
    }
    this.counters.get(key)?.();
    this.syncActions();
    this.updateReaderMetadata();
    if (key === "cover") void this.renderCover();
  }

  private queueRefresh(file: TFile): void {
    this.generation++;
    this.syncActions();
    window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      if (this.closed) return;
      if (this.busy) this.queueRefresh(file);
      else void this.loadFile(file);
    }, 350);
  }

  async loadCurrent(): Promise<void> {
    const file = currentNote(this.app) ?? (this.snapshot ? this.app.vault.getFileByPath(this.snapshot.notePath) : null);
    if (file) return this.loadFile(file);
    this.source.setText("先打开一篇 Markdown 笔记");
    this.showStatus("打开笔记后，选择一款模板即可排版。");
  }

  async loadFile(file: TFile): Promise<void> {
    if (this.closed) return;
    const ticket = ++this.sourceSequence;
    this.generation++;
    this.rendering = true;
    this.source.setText(file.path);
    this.syncActions();
    try {
      const snapshot = await captureNote(this.app, file, this.platform);
      if (ticket !== this.sourceSequence || this.closed) return;
      if (this.snapshot?.notePath !== file.path) this.screen.scrollTop = 0;
      this.snapshot = snapshot;
      const meta = { ...snapshot.metadata, ...this.plugin.drafts[this.platform][file.path] };
      for (const key of META_KEYS) {
        if (this.fields[key].value !== meta[key]) this.fields[key].value = meta[key];
        this.counters.get(key)?.();
      }
      this.updateReaderMetadata();
      await this.render();
      void this.renderCover();
    } catch (error) {
      if (ticket !== this.sourceSequence || this.closed) return;
      this.rendering = false;
      this.article = undefined;
      this.paper.empty();
      this.showError(error);
      this.syncActions();
    }
  }

  private applyOptions(): void {
    this.plugin.saveSoon();
    this.syncThemeControls();
    void this.render();
  }

  async selectTheme(id: string): Promise<void> {
    this.plugin.options = withTheme(this.plugin.options, id);
    this.plugin.saveSoon();
    this.syncThemeControls();
    await this.render();
  }

  async render(): Promise<void> {
    if (!this.snapshot || this.closed) return;
    const ticket = ++this.generation;
    this.rendering = true;
    this.syncActions();
    this.showStatus("正在更新正文排版…");
    try {
      const { article, assets } = await renderNote(this.app, this.snapshot, { ...this.plugin.options }, this.platform);
      if (ticket !== this.generation || this.closed) return;
      const scroll = this.screen.scrollTop;
      this.paper.replaceChildren(buildBody(article, assets));
      this.screen.scrollTop = scroll;
      this.article = article;
      this.assets = assets;
      this.readyGeneration = ticket;
      this.updatePreviewSurface();
      this.renderImageBar(article.assetIds);
      this.warnings.empty();
      for (const warning of article.warnings) this.warnings.createEl("p", { text: warning });
      this.stats.setText(`${article.plainText.replace(/\s/g, "").length} 字 · ${article.assetIds.length} 处图片`);
      this.showStatus(article.warnings.length ? "有内容放不进去，处理上面的提示后即可复制。" : "已就绪");
    } catch (error) {
      if (ticket !== this.generation || this.closed) return;
      this.article = undefined;
      this.paper.empty();
      this.showError(error);
    } finally {
      if (ticket === this.generation && !this.closed) {
        this.rendering = false;
        this.syncActions();
      }
    }
  }

  private payload(textOnly = false): RichPayload {
    if (!this.article || this.rendering || this.readyGeneration !== this.generation) throw new Error("正文仍在更新，请稍后操作");
    return richPayload(this.article, this.assets, textOnly);
  }

  async copyRich(): Promise<string> {
    if (this.platform === "x") {
      this.payload();
      const payload = xPayload(this.article!);
      await copyRich(this.contentEl.win, payload);
      this.showStatus(`X 长文正文已复制${payload.imageCount ? `，含 ${payload.imageCount} 处图片占位` : ""}。标题和封面请单独填写。`);
      return "已复制正文 ✓";
    }
    const payload = this.payload();
    await copyRich(this.contentEl.win, payload);
    this.showStatus(`正文图文已复制 · ${payload.imageCount} 处图片。标题、作者、摘要与封面请单独填写。`);
    return "已复制正文 ✓";
  }

  private async copyText(): Promise<string> {
    await copyRich(this.contentEl.win, this.payload(true));
    this.showStatus("正文排版已复制，不含图片。");
    return "已复制排版 ✓";
  }

  private async copyMeta(key: MetaKey, label: string): Promise<string> {
    await copyPlain(this.contentEl.win, this.fields[key].value);
    this.showStatus(label + "已复制，请粘到微信对应栏位。");
    return "已复制 ✓";
  }

  /** 复制封面的绝对路径：上传窗口里按 ⌘⇧G 粘贴，就能直接选中。 */
  private async copyCoverPath(): Promise<string> {
    const file = this.snapshot && this.app.metadataCache.getFirstLinkpathDest(parseImageLink(this.coverLink()).link, this.snapshot.notePath);
    const { adapter } = this.app.vault;
    if (!file || !(adapter instanceof FileSystemAdapter)) throw new Error("仓库里找不到这张封面，请重新选择");
    await copyPlain(this.contentEl.win, adapter.getFullPath(file.path));
    this.showStatus(Device.isMacOS ? "封面路径已复制。在上传窗口按 ⌘⇧G，粘贴后回车。" : "封面路径已复制。在上传窗口的文件名栏粘贴后回车。");
    return "已复制 ✓";
  }

  private coverLink(): string {
    return this.fields.cover.value.trim().replace(/^!?\[\[|\]\]$/g, "");
  }

  private async exportHTML(): Promise<string> {
    const { html } = this.payload();
    const title = this.fields.title.value || "正文";
    const escaped = title.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const theme = themeById(this.plugin.options.theme);
    const css = this.plugin.options.appearance !== "fixed"
      ? "body{background:#fff;color:#303030}@media(prefers-color-scheme:dark){body{background:#1c1c1e;color:#e5e5e7}}"
      : `body{background:${theme.background};color:${theme.ink}}`;
    const page = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaped}</title><style>body{max-width:680px;padding:28px;margin:auto}${css}</style></head><body>${html}</body></html>`;
    const folder = normalizePath("公众号工作台导出");
    if (!this.app.vault.getFolderByPath(folder)) await this.app.vault.createFolder(folder);
    const path = `${folder}/${safeFileName(title)}-${Date.now()}.html`;
    await this.app.vault.create(path, page);
    this.showStatus("正文 HTML 已导出：" + path);
    return "已导出 ✓";
  }

  private async renderCover(): Promise<void> {
    const ticket = ++this.coverSequence;
    this.coverArea.empty();
    const path = this.coverLink();
    if (!path || !this.snapshot) return;
    try {
      const asset = await loadImage(this.app, this.snapshot.notePath, parseImageLink(path).link, this.plugin.options.compressImages);
      if (ticket !== this.coverSequence || this.closed) return;
      this.coverArea.createEl("img", { attr: { alt: "封面预览", src: asset.url } });
    } catch (error) {
      if (ticket !== this.coverSequence || this.closed) return;
      this.coverArea.createEl("p", { cls: "vie-mp-help", text: "封面不可用：" + (error instanceof Error ? error.message : String(error)) });
    }
  }
}
