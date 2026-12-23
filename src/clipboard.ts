import { encodeCanvas, type ImageAsset } from "./images";
import type { Article } from "./render";

export interface RichPayload {
  html: string;
  text: string;
  imageCount: number;
}

const MAX_PAYLOAD = 40 * 1024 * 1024;

/** 把占位图片换成真实数据，返回可直接放进预览或剪贴板的正文节点。 */
export function buildBody(article: Article, assets: Map<string, ImageAsset>, textOnly = false): HTMLElement {
  const root = article.root.cloneNode(true) as HTMLElement;
  for (const img of Array.from(root.querySelectorAll("img"))) {
    if (textOnly) {
      img.remove();
      continue;
    }
    const id = img.getAttribute("data-vie-asset");
    const asset = id ? assets.get(id) : undefined;
    if (!asset) throw new Error("图片尚未准备好，请先同步笔记");
    img.setAttribute("src", asset.url);
    img.removeAttribute("data-vie-asset");
  }
  return root;
}

function toPlainText(body: HTMLElement): string {
  const root = body.cloneNode(true) as HTMLElement;
  root.querySelectorAll("img").forEach((img) => img.replaceWith("[图片]"));
  root.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  root.querySelectorAll("th,td").forEach((cell) => cell.append("\t"));
  root.querySelectorAll("h1,h2,h3,h4,h5,h6,p,section,blockquote,li,tr").forEach((el) => el.append("\n"));
  return (root.textContent ?? "").replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** X 长文：图片粘贴会丢失，正文里先放编号占位，图片再逐张复制。 */
export function xPayload(article: Article): RichPayload {
  if (article.warnings.length) throw new Error("请先解决正文中的提示，再复制");
  const root = article.root.cloneNode(true) as HTMLElement;
  const images = Array.from(root.querySelectorAll("img"));
  images.forEach((img, i) => img.replaceWith(`【图 ${i + 1}】`));
  return { html: root.innerHTML, text: toPlainText(root), imageCount: images.length };
}

export function richPayload(article: Article, assets: Map<string, ImageAsset>, textOnly = false): RichPayload {
  if (article.warnings.length) throw new Error("请先解决正文中的提示，再复制或导出");
  const body = buildBody(article, assets, textOnly);
  const html = body.outerHTML;
  if (html.length > MAX_PAYLOAD) throw new Error("图文内容超过 40MB，请在设置里开启“自动压缩大图”或减少图片");
  return { html, text: toPlainText(body), imageCount: body.querySelectorAll("img").length };
}

/** 窗口没有焦点时系统会拒绝写剪贴板：拉回焦点再试一次。 */
async function write(win: Window, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    if (!(error instanceof Error) || !/not focused/i.test(error.message)) throw error;
    win.focus();
    for (let i = 0; i < 20 && !win.document.hasFocus(); i++) await sleep(50);
    if (!win.document.hasFocus()) throw new Error("复制时窗口失去了焦点，请点一下工作台再试");
    await action();
  }
}

export async function copyRich(win: Window, payload: RichPayload): Promise<void> {
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><!--StartFragment-->${payload.html}<!--EndFragment--></body></html>`;
  await write(win, () =>
    win.navigator.clipboard.write([
      new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([payload.text], { type: "text/plain" }) }),
    ]),
  );
}

/** 系统剪贴板只收 PNG；长边收到 1600，避免体积过大。 */
export async function copyImage(win: Window, asset: ImageAsset): Promise<void> {
  const image = new Image();
  image.src = asset.url;
  await image.decode();
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = createEl("canvas");
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = new Blob([encodeCanvas(canvas, "image/png")], { type: "image/png" });
  await write(win, () => win.navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]));
}

export async function copyPlain(win: Window, text: string): Promise<void> {
  if (!text.trim()) throw new Error("该字段为空，没有可复制的内容");
  await write(win, () => win.navigator.clipboard.writeText(text));
}
