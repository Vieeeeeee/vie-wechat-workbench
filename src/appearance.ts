/** 自适应配色：去掉写死的文字色与底色，跟随微信的明暗模式。 */
export function adaptiveStyle(style: string): string {
  const kept = style
    .split(";")
    .map((s) => s.trim())
    .filter((d) => d && !/^background(?:-color|-image)?\s*:/i.test(d) && !/^color\s*:/i.test(d));
  return kept.join(";") + ";color:inherit;";
}

export function outputStyle(style: string, adaptive: boolean): string {
  return adaptive ? adaptiveStyle(style) : style;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const FALLBACK = "#6b83a4";

/** 保证点色在白底和深色底上都看得清；不够时逐步向雾蓝靠拢。 */
export function readerAccent(hex: string): string {
  const source = /^#[0-9a-f]{6}$/i.test(hex) ? hex : FALLBACK;
  const valid = (c: string) => contrast(c, "#ffffff") >= 3 && contrast(c, "#1c1c1e") >= 3;
  if (valid(source)) return source;
  const from = channels(source);
  const to = channels(FALLBACK);
  for (let step = 1; step <= 10; step++) {
    const mix = "#" + from.map((v, i) => Math.round((v * (10 - step) + to[i]! * step) / 10).toString(16).padStart(2, "0")).join("");
    if (valid(mix)) return mix;
  }
  return FALLBACK;
}
