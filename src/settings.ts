import { THEMES, themeById } from "./themes";

export interface RenderOptions {
  appearance: "adaptive" | "fixed";
  theme: string;
  color: string;
  fontSize: number;
  lineHeight: number;
  /** 自动压缩过大的图片。 */
  compressImages: boolean;
  /** 微信正文里的外链点不开，改为文末列出网址。 */
  linkNotes: boolean;
  /** 把图片说明文字显示为图注。 */
  captions: boolean;
}

/** 同一篇笔记的两个输出版本。 */
export type Platform = "wechat" | "x";

export type SectionKey = "templates" | "typography" | "appearance" | "metadata" | "preview";

export interface PreviewSettings {
  controlsHidden: boolean;
  sections: Record<SectionKey, boolean>;
  platform: Platform;
  device: "phone" | "desktop";
  phoneWidth: number;
  zoom: "fit" | "actual";
  accountName: string;
}

export const PHONES: Record<number, number> = { 375: 812, 390: 844, 414: 896 };

const DEFAULT_SECTIONS: Record<SectionKey, boolean> = { templates: true, typography: false, appearance: false, metadata: false, preview: false };

const clamp = (value: unknown, min: number, max: number, fallback: number) => Math.max(min, Math.min(max, Number(value) || fallback));

export function sanitizeOptions(value: Partial<RenderOptions> = {}): RenderOptions {
  const theme = themeById(value.theme ?? THEMES[0]!.id);
  return {
    appearance: value.appearance === "fixed" ? "fixed" : "adaptive",
    theme: theme.id,
    color: /^#[0-9a-f]{6}$/i.test(value.color ?? "") ? value.color! : theme.color,
    fontSize: clamp(value.fontSize, 12, 24, theme.fontSize),
    lineHeight: clamp(value.lineHeight, 1.3, 2.5, theme.lineHeight),
    compressImages: value.compressImages !== false,
    linkNotes: value.linkNotes === true,
    captions: value.captions === true,
  };
}

export function sanitizePreview(value: Partial<PreviewSettings> = {}): PreviewSettings {
  const sections = { ...DEFAULT_SECTIONS };
  for (const key of Object.keys(sections) as SectionKey[]) {
    const saved = value.sections?.[key];
    if (typeof saved === "boolean") sections[key] = saved;
  }
  return {
    controlsHidden: value.controlsHidden === true,
    sections,
    platform: value.platform === "x" ? "x" : "wechat",
    device: value.device === "desktop" ? "desktop" : "phone",
    phoneWidth: Number(value.phoneWidth) in PHONES ? Number(value.phoneWidth) : 375,
    zoom: value.zoom === "actual" ? "actual" : "fit",
    accountName: typeof value.accountName === "string" ? value.accountName.slice(0, 40) : "",
  };
}

export function readerMetrics(settings: PreviewSettings, availableWidth: number, availableHeight: number) {
  const phone = settings.device === "phone";
  const width = phone ? settings.phoneWidth + 12 : 737;
  const height = phone ? (PHONES[settings.phoneWidth] ?? 812) + 12 : Math.max(480, availableHeight - 16);
  const scale = settings.zoom === "fit" ? Math.max(0.1, Math.min(1, (availableWidth - 16) / width, (availableHeight - 16) / height)) : 1;
  return { width, height, scale, bodyWidth: phone ? settings.phoneWidth - 40 : 677 };
}
