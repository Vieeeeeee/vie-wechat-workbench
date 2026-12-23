import { Component, MarkdownRenderer, type App } from "obsidian";
import { IMAGE_EXTENSIONS, loadImage, parseImageLink, type ImageAsset } from "./images";
import type { NoteSnapshot } from "./note";
import type { RenderOptions } from "./settings";
import { bodyStyle, bodyStyles, type PartName, type StyleMap } from "./themes";

export interface Article {
  root: HTMLElement;
  plainText: string;
  assetIds: string[];
  warnings: string[];
}

export interface RenderResult {
  article: Article;
  assets: Map<string, ImageAsset>;
}

const all = (root: Element, selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
const unwrap = (el: Element) => el.replaceWith(...Array.from(el.childNodes));

/** 处理一篇笔记：先把 Obsidian 的渲染结果换成微信留得住的结构，再写入行内样式。 */
class Converter {
  readonly warnings = new Set<string>();
  readonly assets = new Map<string, ImageAsset>();
  /** 不按标签名取样式的节点。 */
  private readonly custom = new Map<Element, string>();
  private readonly styles: StyleMap;

  constructor(
    private readonly app: App,
    private readonly note: NoteSnapshot,
    private readonly options: RenderOptions,
    private readonly root: HTMLElement,
  ) {
    this.styles = bodyStyles(options);
  }

  private part(el: Element, name: PartName, extra = ""): void {
    this.custom.set(el, (this.styles[name] ?? "") + extra);
  }

  async run(): Promise<void> {
    this.dropInterface();
    this.rejectUnsupported();
    this.convertTasks();
    this.convertCallouts();
    this.convertCode();
    this.convertTables();
    await this.convertImages();
    const footnotes = this.convertFootnotes();
    this.convertLinks(footnotes);
    this.applyStyles();
  }

  private dropInterface(): void {
    all(this.root, "script,style,.copy-code-button,.collapse-indicator,.heading-collapse-indicator,.callout-icon,.callout-fold,.edit-block-button,.footnote-backref").forEach((el) => el.remove());
  }

  private rejectUnsupported(): void {
    const reject = (selector: string, message: string) => {
      for (const el of all(this.root, selector)) {
        this.warnings.add(message);
        el.remove();
      }
    };
    reject(".mermaid,.block-language-mermaid,code.language-mermaid", "Mermaid 图表：请先导出成图片，再插入笔记");
    reject(".math,mjx-container", "数学公式：请先截成图片，再插入笔记");
    for (const el of all(this.root, ".internal-embed")) {
      if (el.hasClass("image-embed") || IMAGE_EXTENSIONS.test(parseImageLink(el.getAttribute("src") ?? "").link)) continue;
      this.warnings.add("嵌入的笔记、音视频或文件：请改为正文或图片（" + (el.getAttribute("src") ?? "未知") + "）");
      el.remove();
    }
    reject("iframe,object,embed,video,audio,form,button,svg,canvas,input:not([type=checkbox])", "网页、音视频或插件生成的内容：微信正文不支持，请改为图片或在微信里插入");
  }

  private convertTasks(): void {
    // 同一列表里混着的普通条目，去掉项目符号后补一个圆点。
    for (const list of all(this.root, "ul,ol")) {
      const items = Array.from(list.children);
      const isTask = (li: Element) => !!li.querySelector(":scope > input[type=checkbox],:scope > p > input[type=checkbox]");
      if (items.some(isTask)) for (const li of items) if (!isTask(li)) li.prepend("• ");
    }
    for (const box of all(this.root, "input[type=checkbox]")) {
      const item = box.closest("li");
      const checked = (box as HTMLInputElement).checked || box.hasAttribute("checked") || !!item?.hasClass("is-checked");
      const list = item?.parentElement;
      if (list) this.part(list, "taskList");
      box.replaceWith(checked ? "☑ " : "☐ ");
    }
  }

  private convertCallouts(): void {
    // 从内到外，嵌套的提示框也能处理。
    for (const el of all(this.root, ".callout").reverse()) {
      const box = createEl("section");
      const title = el.querySelector(":scope > .callout-title .callout-title-inner")?.textContent?.trim();
      if (title) this.part(box.createEl("p", { text: title }), "calloutTitle");
      const content = el.querySelector(":scope > .callout-content");
      if (content) box.append(...Array.from(content.childNodes));
      this.part(box, "callout");
      el.replaceWith(box);
    }
  }

  private convertCode(): void {
    for (const pre of all(this.root, "pre")) {
      const box = createEl("section");
      const code = box.createEl("code");
      code.append(...Array.from((pre.querySelector("code") ?? pre).childNodes));
      for (const token of all(code, ".token")) {
        if (token.hasClass("comment")) this.part(token, "codeComment");
      }
      // 微信会合并空格、吞掉换行，这里换成不换行空格和 <br>。
      const walker = activeDocument.createTreeWalker(code, NodeFilter.SHOW_TEXT);
      const texts: Text[] = [];
      while (walker.nextNode()) texts.push(walker.currentNode as Text);
      const last = texts[texts.length - 1];
      if (last) last.data = last.data.replace(/\n+$/, "");
      let lineStart = true;
      for (const text of texts) {
        const nodes: (string | HTMLElement)[] = [];
        text.data.split("\n").forEach((line, i) => {
          if (i > 0) {
            nodes.push(createEl("br"));
            lineStart = true;
          }
          if (!line) return;
          let value = line.replace(/\t/g, "    ").replace(/ {2,}/g, (run) => "\u00a0".repeat(run.length));
          if (lineStart) value = value.replace(/^ /, "\u00a0");
          nodes.push(value);
          lineStart = false;
        });
        text.replaceWith(...nodes);
      }
      this.part(box, "codeBlock");
      this.part(code, "codeText");
      pre.replaceWith(box);
    }
  }

  private convertTables(): void {
    for (const table of all(this.root, "table")) {
      for (const cell of all(table, "th,td")) {
        const align = cell.style.textAlign || cell.getAttribute("align") || "left";
        this.custom.set(cell, (this.styles[cell.tagName.toLowerCase()] ?? "") + `text-align:${/^(left|right|center)$/.test(align) ? align : "left"};`);
      }
      const wrap = createEl("section");
      this.part(wrap, "tableWrap");
      table.replaceWith(wrap);
      wrap.append(table);
    }
  }

  private async convertImages(): Promise<void> {
    for (const el of all(this.root, ".internal-embed,img")) {
      if (!this.root.contains(el)) continue;
      const raw = el.getAttribute("src") ?? "";
      const { link, width } = parseImageLink(raw);
      try {
        if (!raw) throw new Error("有一处图片缺少路径");
        const asset = await loadImage(this.app, this.note.notePath, link, this.options.compressImages);
        this.assets.set(asset.id, asset);
        const img = createEl("img");
        img.setAttribute("data-vie-asset", asset.id);
        const w = Number(el.getAttribute("width")) || width;
        this.custom.set(img, (this.styles.img ?? "") + (w ? `width:${w}px;` : ""));
        const alt = (el.getAttribute("alt") ?? "").trim();
        el.replaceWith(img);
        const named = alt && alt !== raw && alt !== link && !IMAGE_EXTENSIONS.test(alt) && !/^\d+(x\d+)?$/.test(alt);
        if (this.options.captions && named) {
          const caption = createSpan({ text: alt });
          this.part(caption, "caption");
          img.after(caption);
        }
      } catch (error) {
        this.warnings.add(error instanceof Error ? error.message : String(error));
        el.replaceWith(`[图片不可用：${link}]`);
      }
    }
  }

  /** 脚注编号保留为上标，文末注释改成普通段落。返回脚注条数。 */
  private convertFootnotes(): number {
    for (const a of all(this.root, "a.footnote-link,.footnote-ref a")) {
      a.replaceWith(`[${(a.textContent ?? "").replace(/[[\]]/g, "")}]`);
    }
    const section = this.root.querySelector(".footnotes");
    if (!section) return 0;
    const items = all(section, "li");
    this.appendNotes("注释", items.map((li, i) => {
      const line = createEl("p", { text: `[${i + 1}] ` });
      for (const p of all(li, "p")) unwrap(p);
      line.append(...Array.from(li.childNodes));
      return line;
    }));
    section.remove();
    return items.length;
  }

  private convertLinks(offset: number): void {
    const notes: HTMLElement[] = [];
    for (const a of all(this.root, "a")) {
      const href = a.getAttribute("href") ?? "";
      let url: URL | null = null;
      try {
        url = a.hasClass("internal-link") || a.hasClass("tag") ? null : new URL(href);
      } catch {
        // 站内锚点或相对地址，微信里没有意义。
      }
      if (!url || !/^https?:$/.test(url.protocol)) {
        unwrap(a);
        continue;
      }
      if (!this.options.linkNotes || url.hostname === "mp.weixin.qq.com") continue;
      const text = a.textContent?.trim() ?? "";
      if (text !== href) {
        const index = offset + notes.length + 1;
        a.after(createEl("sup", { text: `[${index}]` }));
        notes.push(createEl("p", { text: `[${index}] ${text}：${href}` }));
      }
      unwrap(a);
    }
    if (notes.length) this.appendNotes("参考链接", notes);
  }

  private appendNotes(title: string, lines: HTMLElement[]): void {
    const heading = createEl("p", { text: title });
    this.part(heading, "notesTitle");
    for (const line of lines) this.part(line, "note");
    this.root.append(heading, ...lines);
  }

  private applyStyles(): void {
    for (const el of all(this.root, "*")) {
      const keep = ["data-vie-asset", "colspan", "rowspan", "start"].map((name) => [name, el.getAttribute(name)] as const);
      const href = el.tagName === "A" ? el.getAttribute("href") : null;
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name);
      for (const [name, value] of keep) if (value !== null) el.setAttribute(name, value);
      if (href) el.setAttribute("href", href);
      let style = this.custom.get(el) ?? this.styles[el.tagName.toLowerCase()] ?? "";
      const nested = el.tagName === "P" && el.parentElement !== this.root;
      if (nested && el.matches(":last-child")) style += "margin-bottom:0;";
      if (nested) style += "text-indent:0;";
      if (el === this.root.firstElementChild && /^H[1-6]$/.test(el.tagName)) style += "margin-top:0;";
      if (style) el.setAttribute("style", style);
    }
  }
}

export async function renderNote(app: App, note: NoteSnapshot, options: RenderOptions): Promise<RenderResult> {
  const root = createEl("section");
  const owner = new Component();
  owner.load();
  try {
    await MarkdownRenderer.render(app, note.markdown, root, note.notePath, owner);
    const converter = new Converter(app, note, options, root);
    await converter.run();
    root.setAttribute("style", bodyStyle(options));
    return {
      article: {
        root,
        plainText: root.textContent ?? "",
        assetIds: all(root, "img[data-vie-asset]").map((img) => img.getAttribute("data-vie-asset") ?? ""),
        warnings: Array.from(converter.warnings),
      },
      assets: converter.assets,
    };
  } finally {
    owner.unload();
  }
}
