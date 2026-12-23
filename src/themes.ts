import { outputStyle, readerAccent } from "./appearance";
import type { RenderOptions } from "./settings";

export type StyleMap = Record<string, string>;

export interface Theme {
  id: string;
  name: string;
  description: string;
  color: string;
  /** false 时章节标题不使用点色。 */
  chapterColor?: boolean;
  fontSize: number;
  lineHeight: number;
  background: string;
  ink: string;
  styles: StyleMap;
}

const base = { fontSize: 16, lineHeight: 1.9, background: "#ffffff", ink: "#303030" };
const profile = (p: Omit<Theme, keyof typeof base> & Partial<typeof base>): Theme => ({ ...base, ...p });

export const THEMES: Theme[] = [
  profile({ id: "editorial", name: "杂志长文", description: "编辑部式顶线，大章节、左对齐正文与两端细线引文。适合观点长文。", color: "#a16b70", styles: {
    h2: "font-size:23px;font-weight:600;margin:40px 0 20px;padding-top:12px;border-top:1px solid $accent;letter-spacing:-.02em;",
    h3: "font-size:17px;font-weight:600;margin:28px 0 12px;",
    blockquote: "border-top:1px solid $accent;border-bottom:1px solid $accent;padding:18px 4px;margin:30px 0;font-size:17px;line-height:1.85;",
    p: "margin:0 0 20px;",
    hr: "border:0;border-top:1px solid $accent;width:40px;margin:36px 0;"
  } }),
  profile({ id: "minimal", name: "极简专栏", description: "无框无分隔的纯文字版。小标题、宽松段距，点色仅留在引文侧线。", color: "#5d8879", chapterColor: false, lineHeight: 2, styles: {
    h2: "font-size:18px;font-weight:600;margin:38px 0 16px;",
    h3: "font-size:16px;font-weight:600;margin:26px 0 12px;",
    p: "margin:0 0 25px;letter-spacing:.025em;",
    blockquote: "border-left:1px solid $accent;padding:0 0 0 18px;margin:28px 0;font-size:15px;",
    hr: "border:0;width:24px;border-top:1px solid $accent;margin:38px auto;"
  } }),
  profile({ id: "proposal", name: "设计提案", description: "左侧细线组织章节，标题与引文有相同的缩进轴线。适合方法与案例。", color: "#6b83a4", fontSize: 15, lineHeight: 1.9, styles: {
    h2: "font-size:18px;font-weight:600;margin:32px 0 18px;padding:4px 0 4px 14px;border-left:2px solid $accent;",
    h3: "font-size:15px;font-weight:600;margin:26px 0 12px;padding-left:16px;",
    blockquote: "border:1px solid $accent;padding:16px 18px;margin:24px 0;font-size:14px;line-height:1.85;",
    p: "margin:0 0 18px;",
    ul: "padding-left:22px;margin:20px 0;",
    li: "margin:12px 0;"
  } }),
  profile({ id: "warm", name: "温和随笔", description: "居中的短下划线章节，段落保持左对齐，适合生活与人物随笔。", color: "#a78362", lineHeight: 2, styles: {
    h2: "display:table;max-width:100%;font-size:19px;font-weight:500;margin:38px auto 24px;padding:0 6px 8px;text-align:center;border-bottom:1px solid $accent;letter-spacing:.07em;",
    h3: "font-size:16px;font-weight:500;margin:28px 0 16px;",
    p: "margin:0 0 23px;",
    blockquote: "text-align:center;font-size:16px;line-height:2;padding:18px 12px;border-top:1px dotted $accent;border-bottom:1px dotted $accent;margin:30px 12px;",
    hr: "border:0;border-top:1px solid $accent;width:32px;margin:36px auto;"
  } }),
  profile({ id: "journal", name: "研究手记", description: "小号章节、字距与底线，短段落和点状分隔。适合分析与读书记录。", color: "#7c8792", chapterColor: false, fontSize: 15, lineHeight: 1.85, styles: {
    h2: "font-size:15px;font-weight:600;letter-spacing:.1em;margin:30px 0 16px;padding:0 0 10px;border-bottom:1px solid $accent;",
    h3: "font-size:14px;font-weight:600;margin:22px 0 12px;letter-spacing:.04em;",
    blockquote: "padding:14px 0 14px 14px;border-left:1px dotted $accent;margin:22px 0;font-size:13px;line-height:1.9;",
    p: "margin:0 0 16px;",
    li: "margin:5px 0;",
    hr: "border:0;border-top:1px dotted $accent;margin:28px 0;"
  } }),
  profile({ id: "gallery", name: "作品画廊", description: "大留白、居中大章节与小号说明。图片完整铺开，适合作品集。", color: "#948099", chapterColor: false, fontSize: 15, lineHeight: 1.9, styles: {
    h2: "font-size:24px;font-weight:500;text-align:center;margin:52px 0 30px;letter-spacing:.06em;",
    h3: "font-size:14px;font-weight:500;text-align:center;letter-spacing:.12em;margin:30px 0 18px;",
    p: "margin:0 0 22px;",
    blockquote: "text-align:center;padding:16px 20px;margin:32px 0;border-top:1px solid $accent;font-size:13px;line-height:2;",
    img: "max-width:100%;height:auto;display:block;margin:36px auto 28px;",
    hr: "border:0;width:32px;border-top:1px solid $accent;margin:44px auto;"
  } }),
  profile({ id: "letter", name: "一封来信", description: "右对齐小标题、首行缩进和无框引文，让段落像一封认真写的信。", color: "#9b8174", chapterColor: false, lineHeight: 2.1, styles: {
    h2: "font-size:17px;font-weight:500;text-align:right;margin:38px 0 24px;letter-spacing:.08em;",
    h3: "font-size:15px;font-weight:500;text-align:right;margin:28px 0 18px;",
    p: "margin:0 0 20px;text-indent:2em;",
    blockquote: "padding:0 12px;margin:32px 0;font-size:15px;font-style:italic;line-height:2;",
    hr: "border:0;width:40px;border-top:1px solid $accent;margin:38px 0 38px auto;"
  } }),
  profile({ id: "brief", name: "清晰简报", description: "短标题与紧凑正文，清单逐条分隔。适合周报、步骤与要点整理。", color: "#5b8c94", fontSize: 15, lineHeight: 1.8, styles: {
    h2: "font-size:16px;font-weight:600;margin:28px 0 14px;padding:0 0 0 10px;border-left:2px solid $accent;",
    h3: "font-size:14px;font-weight:600;margin:20px 0 10px;",
    p: "margin:0 0 14px;",
    ul: "padding-left:20px;margin:0 0 20px;list-style-type:square;",
    ol: "padding-left:22px;margin:0 0 20px;",
    li: "margin:0;padding:9px 0;border-bottom:1px dotted $accent;",
    blockquote: "padding:12px 0;border-top:1px solid $accent;border-bottom:1px solid $accent;margin:20px 0;font-size:13px;line-height:1.85;",
    hr: "border:0;border-top:1px solid $accent;margin:24px 0;"
  } })
];

export function themeById(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}

/** 换模板：点色、字号、行距回到该模板默认，其余选项保留。 */
export function withTheme(options: RenderOptions, id: string): RenderOptions {
  const t = themeById(id);
  return { ...options, theme: t.id, color: t.color, fontSize: t.fontSize, lineHeight: t.lineHeight };
}

const LINE = "rgba(127,127,127,.28)";
const FILL = "rgba(127,127,127,.09)";
const MONO = "Menlo,Consolas,'Courier New',monospace";
const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"];

const COMMON: StyleMap = {
  p: "margin:0 0 19px;",
  h1: "font-size:22px;font-weight:600;margin:32px 0 20px;",
  h4: "font-size:16px;font-weight:600;margin:22px 0 12px;",
  h5: "font-size:15px;font-weight:600;margin:20px 0 10px;",
  h6: "font-size:14px;font-weight:600;margin:18px 0 10px;",
  ul: "padding-left:22px;margin:0 0 20px;",
  ol: "padding-left:22px;margin:0 0 20px;",
  li: "margin:7px 0;",
  del: "text-decoration:line-through;",
  strong: "font-weight:600;",
  em: "font-style:italic;",
  a: "text-decoration:underline;text-underline-offset:3px;",
  hr: "border:0;border-top:1px solid $accent;margin:30px 0;opacity:.45;",
  img: "max-width:100%;height:auto;display:block;margin:24px auto;",
};

/** 各模板共用的部件：表格、代码、提示框、图注、脚注。只用半透明灰，明暗背景都成立。 */
const PARTS: StyleMap = {
  tableWrap: "margin:24px 0;max-width:100%;overflow-x:auto;",
  table: "width:100%;border-collapse:collapse;font-size:14px;line-height:1.7;",
  th: `border:1px solid ${LINE};padding:8px 10px;font-weight:600;background-color:${FILL};`,
  td: `border:1px solid ${LINE};padding:8px 10px;`,
  codeBlock: `margin:24px 0;padding:14px 16px;border-radius:6px;background-color:${FILL};`,
  codeText: `display:block;font-family:${MONO};font-size:13px;line-height:1.75;letter-spacing:0;text-align:left;text-indent:0;word-break:break-all;`,
  codeComment: "opacity:.55;",
  code: `font-family:${MONO};font-size:.88em;letter-spacing:0;padding:2px 5px;border-radius:3px;background-color:${FILL};`,
  callout: "margin:24px 0;padding:14px 16px;border-left:3px solid $accent;border-radius:3px;background-color:" + FILL + ";",
  calloutTitle: "margin:0 0 8px;font-weight:600;text-indent:0;",
  taskList: "list-style-type:none;padding-left:4px;margin:0 0 20px;",
  caption: "display:block;margin:-14px 0 24px;text-align:center;font-size:12px;line-height:1.7;opacity:.6;text-indent:0;",
  mark: "background-color:transparent;color:inherit;border-bottom:1px solid $accent;",
  sup: "font-size:.72em;line-height:1;vertical-align:super;opacity:.7;",
  notesTitle: `margin:36px 0 10px;padding-top:14px;border-top:1px solid ${LINE};font-size:13px;font-weight:600;opacity:.7;text-indent:0;`,
  note: "margin:0 0 6px;font-size:12px;line-height:1.8;opacity:.7;word-break:break-all;text-indent:0;",
};

export type PartName = "tableWrap" | "codeBlock" | "codeText" | "codeComment" | "callout" | "calloutTitle" | "taskList" | "caption" | "notesTitle" | "note";

export function bodyStyles(options: RenderOptions): StyleMap {
  const t = themeById(options.theme);
  const adaptive = options.appearance !== "fixed";
  const tint = (style: string) => style.replaceAll("$accent", options.color);
  const styles: StyleMap = {};
  for (const [key, style] of Object.entries({ ...COMMON, ...t.styles })) {
    let out = outputStyle(tint(style), adaptive);
    if (HEADINGS.includes(key)) out += "line-height:1.55;";
    if (key === "img") out += "box-sizing:border-box;";
    if (key === "h2" && t.chapterColor !== false) out += `color:${adaptive ? readerAccent(options.color) : options.color};`;
    styles[key] = out;
  }
  for (const [key, style] of Object.entries(PARTS)) styles[key] = tint(style);
  return styles;
}

export function bodyStyle(options: RenderOptions): string {
  const t = themeById(options.theme);
  return outputStyle(
    `font-size:${options.fontSize}px;line-height:${options.lineHeight};color:${t.ink};background:${t.background};word-break:break-word;font-family:inherit;letter-spacing:.015em;`,
    options.appearance !== "fixed",
  );
}
