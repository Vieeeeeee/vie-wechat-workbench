import type { ImageAsset } from "./images";

const WIDTH = 720;
const SCALE = 2;
const PAD_X = 14;
const PAD_Y = 11;
const LINE = 24;
const FONT = '15px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';

interface Cell {
  text: string;
  head: boolean;
  align: string;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  const push = (piece: string) => {
    if (line && ctx.measureText(line + piece).width > max) {
      lines.push(line.trimEnd());
      line = piece.trimStart();
    } else line += piece;
  };
  // 英文按词、中文按字换行；单个词比格子还宽时再按字母拆。
  for (const token of text.match(/[!-~]+|\s|[^!-~\s]/gu) ?? []) {
    if (ctx.measureText(token).width <= max) push(token);
    else for (const char of token) push(char);
  }
  lines.push(line);
  return lines;
}

/** X 长文没有表格，把表格画成一张图。 */
export function tableToImage(table: HTMLTableElement, id: string): ImageAsset {
  const rows: Cell[][] = Array.from(table.rows).map((row) =>
    Array.from(row.cells).map((cell) => ({
      text: (cell.textContent ?? "").replace(/\s+/g, " ").trim(),
      head: cell.tagName === "TH",
      align: cell.style.textAlign || cell.getAttribute("align") || "left",
    })),
  );
  const canvas = createEl("canvas");
  const ctx = canvas.getContext("2d");
  const columns = Math.max(0, ...rows.map((row) => row.length));
  if (!ctx || !columns) throw new Error("表格无法转成图片");
  const setFont = (head: boolean) => (ctx.font = (head ? "600 " : "") + FONT);

  const natural = Array.from({ length: columns }, (_, i) =>
    Math.max(48, ...rows.map((row) => {
      setFont(!!row[i]?.head);
      return Math.min(420, ctx.measureText(row[i]?.text ?? "").width) + PAD_X * 2;
    })),
  );
  const total = natural.reduce((a, b) => a + b, 0);
  const widths = natural.map((w) => (w * WIDTH) / total);
  const layout = rows.map((row) => {
    const cells = row.map((cell, i) => {
      setFont(cell.head);
      return { ...cell, lines: wrapText(ctx, cell.text, widths[i]! - PAD_X * 2) };
    });
    return { cells, height: Math.max(1, ...cells.map((c) => c.lines.length)) * LINE + PAD_Y * 2 };
  });

  canvas.width = WIDTH * SCALE;
  canvas.height = Math.ceil(layout.reduce((sum, row) => sum + row.height, 0) + 1) * SCALE;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#dcdfe3";
  ctx.textBaseline = "middle";
  let y = 0.5;
  for (const row of layout) {
    let x = 0.5;
    row.cells.forEach((cell, i) => {
      const width = widths[i]! - (i === columns - 1 ? 1 : 0);
      if (cell.head) {
        ctx.fillStyle = "#f3f4f6";
        ctx.fillRect(x, y, width, row.height);
      }
      ctx.strokeRect(x, y, width, row.height);
      setFont(cell.head);
      ctx.fillStyle = "#24272b";
      ctx.textAlign = cell.align === "right" ? "right" : cell.align === "center" ? "center" : "left";
      const tx = ctx.textAlign === "right" ? x + width - PAD_X : ctx.textAlign === "center" ? x + width / 2 : x + PAD_X;
      cell.lines.forEach((line, n) => ctx.fillText(line, tx, y + PAD_Y + LINE * (n + 0.5)));
      x += widths[i]!;
    });
    y += row.height;
  }
  return { id, mime: "image/png", url: canvas.toDataURL("image/png") };
}
