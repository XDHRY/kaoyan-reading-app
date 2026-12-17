import { getDb } from "../queries/connection";
import { methodClauses } from "@db/schema";

/** 质量门（v6）：解析产物写入档案前的服务端校验与定向修复支撑。
 *  两条硬规则：
 *  1. methodRefs 只允许引用知识库 method_clauses 表真实存在的 clauseId——虚构 ID 一律剔除，禁止入库；
 *  2. 定位契约：matchedTerms 每条 text 必须是所引段落原文的子串（不区分大小写），
 *     paraNos 必须是文章范围内的正整数数组；主旨题允许 paraNos 覆盖全篇。
 *  合理跨段/全篇定位不被误杀（仅校验"引用真实 + 原文摘录"，不限制段数）。 */

export type QualityIssue = { qNo: number; field: string; detail: string };

let idCache: { ids: Set<string>; at: number } | null = null;
const ID_CACHE_MS = 60_000;

export async function getValidClauseIds(): Promise<Set<string>> {
  if (idCache && Date.now() - idCache.at < ID_CACHE_MS) return idCache.ids;
  const db = getDb();
  const rows = await db.select({ id: methodClauses.clauseId }).from(methodClauses);
  idCache = { ids: new Set(rows.map((r) => r.id)), at: Date.now() };
  return idCache.ids;
}

/** 定位契约校验：返回违规说明，合规返回 null。 */
export function checkLocateContract(paras: string[], item: Record<string, unknown>): string | null {
  const paraNos = (item.paraNos as number[] | undefined) ?? [];
  if (!Array.isArray(paraNos) || paraNos.length === 0) return "paraNos 为空";
  const oob = paraNos.filter((n) => !Number.isInteger(n) || n < 1 || n > paras.length);
  if (oob.length > 0) return `paraNos 越界: ${oob.join(",")}`;
  // 主旨题：paraNos 覆盖全篇时允许 matchedTerms 在全文中匹配
  const scope = paraNos.length === paras.length ? paras : paraNos.map((n) => paras[n - 1] ?? "");
  const hay = scope.join("\n").toLowerCase();
  const terms = (item.matchedTerms as { stem?: string; text?: string }[] | undefined) ?? [];
  if (!Array.isArray(terms)) return "matchedTerms 不是数组";
  const bad = terms
    .map((t) => (t && typeof t === "object" ? String(t.text ?? "") : ""))
    .filter((text) => text && !hay.includes(text.toLowerCase()));
  if (bad.length > 0) return `matchedTerms 非原文摘录: ${bad.join(" | ")}`;
  return null;
}

export type GateResult = {
  /** 被剔除的虚构 methodRefs 条数（已就地清洗） */
  strippedRefs: number;
  /** 定位契约违规（逐题） */
  locateIssues: QualityIssue[];
};

/** 写入前质量门：就地清洗 methodRefs，并校验 locate 定位契约。 */
export async function enforceQualityGate(opts: {
  items: Record<string, unknown>[];
  locate?: Record<string, unknown>[];
  paragraphs: string[];
}): Promise<GateResult> {
  const valid = await getValidClauseIds();
  let strippedRefs = 0;
  for (const item of opts.items) {
    const refs = item.methodRefs as { clauseId?: string }[] | undefined;
    if (Array.isArray(refs)) {
      const kept = refs.filter((r) => r && typeof r === "object" && r.clauseId && valid.has(String(r.clauseId)));
      strippedRefs += refs.length - kept.length;
      if (kept.length !== refs.length) item.methodRefs = kept;
    }
  }
  const locateIssues: QualityIssue[] = [];
  for (const loc of opts.locate ?? []) {
    const bad = checkLocateContract(opts.paragraphs, loc);
    if (bad) locateIssues.push({ qNo: Number(loc.qNo ?? 0), field: "matchedTerms", detail: bad });
  }
  return { strippedRefs, locateIssues };
}

/** 定向修复提示词：只重写被点名题目的解题产物，硬约束条款 ID 白名单与原文摘录规则。 */
export function buildRepairPrompt(opts: {
  text: string;
  qNo: number;
  stem: string;
  options: string[];
  qaItem: Record<string, unknown>;
  locateItem: Record<string, unknown>;
  issues: QualityIssue[];
  validIds: string[];
}): string {
  return [
    `文章：\n${opts.text}`,
    `第${opts.qNo}题：${opts.stem}\n${opts.options.map((o, i) => `${"ABCD"[i]}. ${o}`).join("\n")}`,
    `本题审题结果：\n${JSON.stringify(opts.qaItem)}`,
    `本题定位结果：\n${JSON.stringify(opts.locateItem)}`,
    `校验官指出的问题（必须逐条改正）：\n${opts.issues.map((i) => `- [${i.field}] ${i.detail}`).join("\n")}`,
    `硬约束：`,
    `1. methodRefs 只能引用以下知识库真实条款 ID（禁止自造）：${opts.validIds.join("、")}`,
    `2. 引用原文必须逐字摘录，不得改写或硬凑`,
    `只输出该题的完整解题 JSON（与常规解题输出同构）。`,
  ].join("\n\n");
}
