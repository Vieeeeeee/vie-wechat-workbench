import { TFile, type App } from "obsidian";
import type { Platform } from "./settings";

export type MetaKey = "title" | "author" | "digest" | "cover";
export type Metadata = Record<MetaKey, string>;
export const META_KEYS: MetaKey[] = ["title", "author", "digest", "cover"];

export interface NoteSnapshot {
  notePath: string;
  markdown: string;
  metadata: Metadata;
}

export function readMetadata(front: Record<string, unknown>, basename: string, platform: Platform): Metadata {
  const get = (...keys: string[]) => {
    const value = keys.map((k) => front[k]).find((v) => v !== undefined && v !== null);
    return typeof value === "string" || typeof value === "number" ? String(value) : Array.isArray(value) ? value.join("、") : "";
  };
  if (platform === "x") {
    return { title: get("X标题", "x_title", "标题", "title") || basename, author: "", digest: "", cover: get("X封面", "x_cover", "封面", "cover") };
  }
  return { title: get("标题", "title") || basename, author: get("作者", "author"), digest: get("摘要", "digest", "description"), cover: get("封面", "cover") };
}

export function stripFrontmatter(md: string): string {
  return md.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
}

export function safeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, "_").trim().slice(0, 100) || "公众号文章";
}

export async function captureNote(app: App, file: TFile, platform: Platform): Promise<NoteSnapshot> {
  const markdown = await app.vault.cachedRead(file);
  const front: Record<string, unknown> = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
  return { notePath: file.path, markdown: stripFrontmatter(markdown), metadata: readMetadata(front, file.basename, platform) };
}

const isNote = (file: unknown): file is TFile => file instanceof TFile && file.extension === "md";

/** 焦点在侧栏或刚启动时 getActiveFile() 为空，改用主编辑区里已打开的笔记。 */
export function currentNote(app: App): TFile | null {
  const active = app.workspace.getActiveFile();
  if (isNote(active)) return active;
  const leaves = [app.workspace.getMostRecentLeaf(app.workspace.rootSplit), ...app.workspace.getLeavesOfType("markdown")];
  for (const leaf of leaves) {
    const path = leaf?.getViewState().state?.file;
    const file = typeof path === "string" ? app.vault.getFileByPath(path) : null;
    if (isNote(file)) return file;
  }
  return null;
}
