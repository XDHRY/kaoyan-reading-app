/** CLI 输出：颜色、表格、JSON、CJK 宽度对齐。 */

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

let colorEnabled = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
let quiet = false;

export function setColor(enabled: boolean): void {
  colorEnabled = enabled;
}

/** --quiet：抑制人类可读输出；--json 与错误/告警不受影响。 */
export function setQuiet(enabled: boolean): void {
  quiet = enabled;
}

function paint(code: string, text: string): string {
  return colorEnabled ? `${code}${text}${ANSI.reset}` : text;
}

export const color = {
  bold: (s: string) => paint(ANSI.bold, s),
  dim: (s: string) => paint(ANSI.dim, s),
  red: (s: string) => paint(ANSI.red, s),
  green: (s: string) => paint(ANSI.green, s),
  yellow: (s: string) => paint(ANSI.yellow, s),
  blue: (s: string) => paint(ANSI.blue, s),
  magenta: (s: string) => paint(ANSI.magenta, s),
  cyan: (s: string) => paint(ANSI.cyan, s),
  gray: (s: string) => paint(ANSI.gray, s),
};

export function line(text = ""): void {
  if (quiet) return;
  process.stdout.write(`${text}\n`);
}

export function section(title: string): void {
  line(`\n${color.cyan("◈")} ${color.bold(title)}`);
}

export function kv(label: string, value: unknown): void {
  line(`  ${color.dim(label.padEnd(12))} ${value === null || value === undefined ? color.gray("—") : String(value)}`);
}

export function ok(text: string): void {
  line(`  ${color.green("✔")} ${text}`);
}

// 诊断信息走 stderr，保证 --json 时 stdout 只有一份可解析 JSON
export function warn(text: string): void {
  process.stderr.write(`  ${color.yellow("!")} ${text}\n`);
}

export function fail(text: string): void {
  process.stderr.write(`  ${color.red("✖")} ${text}\n`);
}

export function jsonOut(value: unknown): void {
  // --quiet 不能吞掉 --json 的结构化输出
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

/** CJK/Emoji 视觉宽度（终端表格对齐用） */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0x200d || (cp >= 0x0300 && cp <= 0x036f)) continue;
    width += isWide(cp) ? 2 : 1;
  }
  return width;
}

function isWide(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  );
}

function pad(text: string, width: number): string {
  const gap = width - displayWidth(text);
  return gap > 0 ? text + " ".repeat(gap) : text;
}

export type Cell = string | number | boolean | null | undefined;

/** 简单表格：自动按 CJK 宽度补齐；rows 为二维数组。 */
export function table(headers: string[], rows: unknown[][]): void {
  if (rows.length === 0) {
    line(color.gray("  （空）"));
    return;
  }
  const widths = headers.map((h, i) =>
    Math.max(displayWidth(h), ...rows.map((r) => displayWidth(cellText(r[i])))),
  );
  const render = (cells: unknown[]) => cells.map((c, i) => pad(cellText(c), widths[i])).join("  ");
  line(`  ${color.bold(render(headers))}`);
  line(`  ${color.dim(widths.map((w) => "─".repeat(w)).join("  "))}`);
  for (const row of rows) line(`  ${render(row)}`);
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "是" : "否";
  return String(value);
}

export function truncate(text: string, max: number): string {
  if (displayWidth(text) <= max) return text;
  let out = "";
  let w = 0;
  for (const ch of text) {
    const cw = isWide(ch.codePointAt(0) ?? 0) ? 2 : 1;
    if (w + cw > max - 1) break;
    out += ch;
    w += cw;
  }
  return `${out}…`;
}
