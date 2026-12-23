import { arrayBufferToBase64, base64ToArrayBuffer, TFile, type App } from "obsidian";

export interface ImageAsset {
  id: string;
  mime: "image/png" | "image/jpeg";
  /** data: 地址，预览与复制共用，不重复编码。 */
  url: string;
}

const MAX_BYTES = 10 * 1024 * 1024;
const COMPRESS_ABOVE = 1.5 * 1024 * 1024;
const MAX_SIDE = 1920;
const CACHE_LIMIT = 80;
const cache = new Map<string, { stamp: string; asset: ImageAsset }>();

export const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|avif|bmp|svg|gif)$/i;

export function clearImageCache(): void {
  cache.clear();
}

export function parseImageLink(raw: string): { link: string; width?: number } {
  const [first = "", ...rest] = raw.split("|");
  let link = first.trim().replace(/^<|>$/g, "");
  try {
    link = decodeURIComponent(link);
  } catch {
    // 文件名里本来就有百分号时，按原样查找。
  }
  const size = rest.map((x) => x.trim()).find((x) => /^\d+(?:x\d+)?$/.test(x));
  return size ? { link, width: Math.min(1600, Math.max(1, parseInt(size, 10))) } : { link };
}

/** 按文件内容判断格式：很多图片的扩展名和真实格式并不一致。 */
export function sniffImage(bytes: Uint8Array): string {
  const text = String.fromCharCode(...bytes.subarray(0, 16));
  if (text.startsWith("\x89PNG")) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (text.startsWith("GIF8")) return "image/gif";
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "image/webp";
  if (text.slice(4, 8) === "ftyp" && /avi[fs]/.test(text.slice(8, 12))) return "image/avif";
  if (text.startsWith("BM")) return "image/bmp";
  if (/<svg[\s>]/i.test(new TextDecoder().decode(bytes.subarray(0, 2048)))) return "image/svg+xml";
  return "";
}

function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return true;
  return false;
}

/** toBlob 会被浏览器推迟到空闲时执行，可能等上几秒；这里用同步编码。 */
export function encodeCanvas(canvas: HTMLCanvasElement, type: ImageAsset["mime"], quality?: number): ArrayBuffer {
  return base64ToArrayBuffer(canvas.toDataURL(type, quality).split(",")[1] ?? "");
}

/** 重新编码为微信可接受的 PNG/JPEG，长边不超过 1920。 */
async function reencode(bytes: Uint8Array<ArrayBuffer>, mime: string): Promise<{ bytes: ArrayBuffer; mime: ImageAsset["mime"] }> {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const w = image.naturalWidth || 1200;
    const h = image.naturalHeight || 800;
    const scale = mime === "image/svg+xml" ? Math.min(3, MAX_SIDE / Math.max(w, h)) : Math.min(1, MAX_SIDE / Math.max(w, h));
    const canvas = createEl("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("无法处理图片");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const type = mime !== "image/jpeg" && hasTransparency(ctx, canvas.width, canvas.height) ? "image/png" : "image/jpeg";
    return { bytes: encodeCanvas(canvas, type, 0.9), mime: type };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadImage(app: App, notePath: string, link: string, compress: boolean): Promise<ImageAsset> {
  if (/^[a-z][a-z\d+.-]*:/i.test(link) || link.startsWith("//")) throw new Error("网络图片不会自动下载，请先存进仓库再引用：" + link);
  const file = app.metadataCache.getFirstLinkpathDest(link, notePath);
  if (!(file instanceof TFile)) throw new Error("找不到图片：" + link);
  const stamp = `${file.stat.mtime}-${file.stat.size}-${String(compress)}`;
  const hit = cache.get(file.path);
  if (hit?.stamp === stamp) return hit.asset;

  const original = new Uint8Array(await app.vault.readBinary(file));
  const mime = sniffImage(original);
  if (!mime) throw new Error("不支持的图片格式：" + file.path);
  if (mime === "image/gif") throw new Error("GIF 粘贴后可能丢失动画，请在微信编辑器里单独上传：" + file.path);
  const native = mime === "image/png" || mime === "image/jpeg";
  let result: { bytes: ArrayBuffer; mime: ImageAsset["mime"] } | null = native ? { bytes: original.buffer, mime } : null;
  if (!result || (compress && original.byteLength > COMPRESS_ABOVE)) {
    let encoded;
    try {
      encoded = await reencode(original, mime);
    } catch {
      throw new Error("图片无法读取，文件可能损坏：" + file.path);
    }
    if (!result || encoded.bytes.byteLength < result.bytes.byteLength) result = encoded;
  }
  if (result.bytes.byteLength > MAX_BYTES) throw new Error("图片超过 10MB，请压缩后再用：" + file.path);

  const asset: ImageAsset = { id: file.path, mime: result.mime, url: `data:${result.mime};base64,${arrayBufferToBase64(result.bytes)}` };
  cache.delete(file.path);
  cache.set(file.path, { stamp, asset });
  for (const key of cache.keys()) {
    if (cache.size <= CACHE_LIMIT) break;
    cache.delete(key);
  }
  return asset;
}
