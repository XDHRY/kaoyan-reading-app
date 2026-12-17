/**
 * 旧离线库自愈：历史版本把 JSON 文本里的 `\\n` 二次解码成裸换行，
 * 导致部分 analyses.payload 不是合法 JSON，drizzle 读取时直接抛
 * "Bad control character in string literal"。这里在加载时只修复
 * 确实解析失败的 JSON 列，不改动正常数据。
 */

type SqlLike = {
  exec: (sql: string) => { columns: string[]; values: unknown[][] }[];
  run: (sql: string, params?: unknown[]) => unknown;
};

/** 把 JSON 字符串内部未转义的控制字符转成合法转义；字符串外原样保留。 */
export function escapeControlCharsInJson(text: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (code < 0x20) {
        if (ch === "\n") out += "\\n";
        else if (ch === "\r") out += "\\r";
        else if (ch === "\t") out += "\\t";
        else if (ch === "\b") out += "\\b";
        else if (ch === "\f") out += "\\f";
        else out += `\\u${code.toString(16).padStart(4, "0")}`;
      } else {
        out += ch;
      }
    } else {
      out += ch;
      if (ch === '"') inString = true;
    }
  }
  return out;
}

const TARGETS: { table: string; column: string }[] = [
  { table: "analyses", column: "payload" },
  { table: "sentence_analyses", column: "payload" },
  { table: "questions", column: "options" },
  { table: "passages", column: "paragraphs" },
  { table: "wrong_items", column: "options" },
  { table: "pipeline_jobs", column: "stages" },
];

/** 返回修复行数；任何单表失败都跳过，不影响启动。 */
export function repairOfflineJson(db: SqlLike): number {
  let repaired = 0;
  for (const { table, column } of TARGETS) {
    let result: { columns: string[]; values: unknown[][] }[] | null = null;
    try {
      result = db.exec(`SELECT id, "${column}" FROM "${table}"`);
    } catch {
      continue;
    }
    if (!result.length) continue;
    for (const [id, raw] of result[0].values) {
      if (typeof raw !== "string") continue;
      try {
        JSON.parse(raw);
        continue;
      } catch {
        // 继续尝试修复
      }
      const fixed = escapeControlCharsInJson(raw);
      try {
        JSON.parse(fixed);
      } catch {
        continue;
      }
      try {
        db.run(`UPDATE "${table}" SET "${column}" = ? WHERE id = ?`, [fixed, id]);
        repaired++;
      } catch {
        // 忽略单行写入失败
      }
    }
  }
  return repaired;
}
