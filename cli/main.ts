/**
 * 考研阅读助手 · 精简 CLI
 *
 * 设计目标：不依赖 MySQL / 浏览器 / 桌面壳，直接在 Node 里加载 public/offline.db，
 * 通过进程内 tRPC caller 调用与 App 完全相同的后端逻辑。适合云电脑上批量调试、
 * 脚本化验收和 CI 冒烟。
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgv, flagStr, flagBool, flagNum, type ParsedArgs } from "./args";
import {
  openCli,
  readLlmConfig,
  writeLlmConfig,
  applyLlm,
  maskKey,
  paths,
  resetWorkDb,
  configPath,
  type CliContext,
  type LlmConfig,
} from "./context";
import {
  setColor,
  setQuiet,
  line,
  section,
  kv,
  ok,
  warn,
  fail,
  jsonOut,
  table,
  color,
  truncate,
} from "./output";
import { Q_TYPES, ERROR_TYPES, BINDING_ROLES } from "../contracts/constants";

type Flags = ParsedArgs["flags"];

interface PassageListItem {
  id: number;
  year: number;
  textNo: number;
  paraCount: number;
  sourceTag?: string | null;
  verifyStatus?: string | null;
  verifyNote?: string | null;
}

interface QuestionRow {
  id: number;
  qNo: number;
  stem: string;
  qType: string;
  options: string[];
  answer: string | null;
  locatorHint?: string | null;
}

interface PassageDetail {
  passage: {
    id: number;
    year: number;
    textNo: number;
    paragraphs: string[];
    sourceTag?: string | null;
    verifyStatus?: string | null;
    verifyNote?: string | null;
  };
  questions: QuestionRow[];
}

const Q_TYPE_ZH = new Map<string, string>(Q_TYPES.map((t) => [t.id, t.name]));
const ERROR_TYPE_ZH = new Map<string, string>(Object.entries(ERROR_TYPES).map(([k, v]) => [k, v.zh]));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function version(root: string): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version?: string };
    return pkg.version ?? "unknown";
  } catch {
    return "unknown";
  }
}

function errText(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { message?: unknown; code?: unknown; data?: { code?: unknown } };
    const msg = typeof e.message === "string" ? e.message : String(error);
    const code = e.data?.code ?? e.code;
    return code ? `[${String(code)}] ${msg}` : msg;
  }
  return String(error);
}

function jsonFlag(flags: Flags, name: string): unknown {
  const raw = flagStr(flags, name);
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`--${name} 不是合法 JSON`);
  }
}

function readJsonFile(file: string): unknown {
  return JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
}

/** 读取 JSON 参数：支持文件路径或 `@内联JSON`；required=false 时缺省返回 undefined。 */
function readJsonArg(flags: Flags, name: string, required: boolean): unknown {
  const raw = flagStr(flags, name);
  if (raw === undefined) {
    if (required) throw new Error(`缺少 --${name}：可传 JSON 文件路径，或 @内联JSON（如 @[{"qNo":1}]）`);
    return undefined;
  }
  if (raw === "") throw new Error(`--${name} 不能为空`);
  if (raw.startsWith("@")) {
    try {
      return JSON.parse(raw.slice(1));
    } catch (error) {
      throw new Error(`--${name} 内联 JSON 解析失败：${errText(error)}`);
    }
  }
  const file = path.resolve(raw);
  if (!fs.existsSync(file)) throw new Error(`--${name} 文件不存在：${file}`);
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`--${name} 不是合法 JSON：${errText(error)}`);
  }
}

/** 读取数组参数：兼容裸数组与 {items|questionAnalysis|locateResult|locate} 包装。 */
function readItemsArg(flags: Flags, name: string, required: boolean): Record<string, unknown>[] {
  const data = readJsonArg(flags, name, required);
  if (data === undefined) return [];
  const wrapped = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  const list = Array.isArray(data)
    ? data
    : (wrapped?.items ?? wrapped?.questionAnalysis ?? wrapped?.locateResult ?? wrapped?.locate);
  if (!Array.isArray(list)) {
    throw new Error(`--${name} 应为数组，或包含 items / questionAnalysis / locateResult 字段的对象`);
  }
  return list as Record<string, unknown>[];
}

/** 读取对象参数：兼容 {structure: {...}} 包装。 */
function readObjectArg(flags: Flags, name: string): Record<string, unknown> | undefined {
  const data = readJsonArg(flags, name, false);
  if (data === undefined) return undefined;
  const wrapped = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  const obj = wrapped?.structure ?? data;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error(`--${name} 应为 JSON 对象（结构分析结果）`);
  }
  return obj as Record<string, unknown>;
}

/** 解析 --kind exam|generated（缺省 exam），非法值直接报错。 */
function parseKind(flags: Flags, fallback: "exam" | "generated" = "exam"): "exam" | "generated" {
  const raw = flagStr(flags, "kind") ?? fallback;
  if (raw !== "exam" && raw !== "generated") {
    throw new Error(`--kind 只能是 exam 或 generated；收到：${raw}`);
  }
  return raw;
}

/** 逗号/范围列表 → 去重升序 id（用于 insight batch 等）。 */
function parseIdList(spec: string, max: number): number[] {
  const ids = new Set<number>();
  for (const part of spec.split(",")) {
    const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error(`--ids 格式不对：${part}（示例 1,2,3 或 1-10）`);
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) ids.add(i);
  }
  const list = [...ids].sort((a, b) => a - b);
  if (list.length === 0) throw new Error("--ids 为空");
  if (list.length > max) throw new Error(`--ids 最多 ${max} 个（收到 ${list.length} 个）`);
  return list;
}

/** 把 A,B,C / 1=A,2=B 解析为 {题目id: 答案}（agent.solve 的 userAnswers 口径）。 */
function parseUserAnswersById(raw: string, questions: QuestionRow[]): Record<string, string> {
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error("--answers 为空");
  const out: Record<string, string> = {};
  const hasPairs = parts.some((p) => p.includes("=") || p.includes(":"));
  if (!hasPairs) {
    if (parts.length > questions.length) {
      throw new Error(`--answers 给了 ${parts.length} 个答案，但本篇章只有 ${questions.length} 题`);
    }
    parts.forEach((value, i) => {
      const letter = value.toUpperCase();
      if (!/^[A-D]$/.test(letter)) throw new Error(`第 ${i + 1} 个答案不是 A-D：${value}`);
      const q = questions[i];
      if (q) out[String(q.id)] = letter;
    });
    return out;
  }
  for (const part of parts) {
    const m = part.match(/^([^=:]+)[=:]([A-Da-d])$/);
    if (!m) throw new Error(`答案对格式应为 题号=A 或 题目ID=A，例如 1=B；收到：${part}`);
    const key = m[1].trim();
    const letter = m[2].toUpperCase();
    if (!/^\d+$/.test(key)) throw new Error(`找不到题号/题目 ID：${key}`);
    const q = questions.find((x) => x.qNo === Number(key)) ?? questions.find((x) => x.id === Number(key));
    out[String(q?.id ?? Number(key))] = letter;
  }
  return out;
}

function fmtDate(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const date = value instanceof Date ? value : new Date(typeof value === "number" ? value : String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().slice(0, 16).replace("T", " ");
}

function procedure(
  caller: CliContext["caller"],
  name: string,
): (input?: Record<string, unknown>) => Promise<unknown> {
  const dot = name.indexOf(".");
  if (dot <= 0) throw new Error(`端点格式应为 router.proc，例如 passage.list；收到：${name}`);
  const domain = name.slice(0, dot);
  const method = name.slice(dot + 1);
  const node = (caller as unknown as Record<string, Record<string, (input?: Record<string, unknown>) => Promise<unknown>>>)[
    domain
  ];
  const fn = node?.[method];
  if (typeof fn !== "function") throw new Error(`未知端点：${name}`);
  return (input) => fn.call(node, input);
}

async function getPassage(ctx: CliContext, ref: string): Promise<PassageDetail> {
  if (!ref) throw new Error("缺少篇目：可传 passage id，或 year:textNo（如 2010:1）");
  if (/^\d{4}:\d+$/.test(ref)) {
    const [year, textNo] = ref.split(":").map(Number);
    const result = (await ctx.caller.passage.byYearText({ year, textNo })) as PassageDetail | null;
    if (!result) throw new Error(`找不到 ${year} 年 Text${textNo}`);
    return result;
  }
  if (!/^\d+$/.test(ref)) throw new Error(`篇目格式不对：${ref}（用 id 或 2010:1）`);
  return (await ctx.caller.passage.detail({ id: Number(ref) })) as unknown as PassageDetail;
}

/** 解析 `--ids 1-10,15` / `--from 1 --to 68`，去重升序。 */
function parseIdRange(flags: Flags, ctx: CliContext): number[] {
  const spec = flagStr(flags, "ids");
  const ids = new Set<number>();
  if (spec) {
    for (const part of spec.split(",")) {
      const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
      if (!m) throw new Error(`--ids 格式不对：${part}（示例 1-10,15）`);
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) ids.add(i);
    }
  } else if (flagBool(flags, "all")) {
    const n = ctx.count("passages");
    for (let i = 1; i <= n; i++) ids.add(i);
  } else {
    const from = flagNum(flags, "from") ?? 1;
    const to = flagNum(flags, "to") ?? from;
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) ids.add(i);
  }
  return [...ids].sort((a, b) => a - b);
}

function parseAnswers(
  raw: string,
  questions: QuestionRow[],
): { byQNo: Map<number, string>; byId: Map<string, string> } {
  const byQNo = new Map<number, string>();
  const byId = new Map<string, string>();
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error("答案为空");

  const hasPairs = parts.some((p) => p.includes("=") || p.includes(":"));
  if (!hasPairs) {
    parts.forEach((value, i) => {
      const letter = value.trim().toUpperCase();
      if (!/^[A-D]$/.test(letter)) throw new Error(`第 ${i + 1} 个答案不是 A-D：${value}`);
      byQNo.set(i + 1, letter);
    });
    return { byQNo, byId };
  }

  for (const part of parts) {
    const m = part.match(/^([^=:]+)[=:]([A-Da-d])$/);
    if (!m) throw new Error(`答案对格式应为 题号=A，例如 1=A；收到：${part}`);
    const key = m[1].trim();
    const letter = m[2].toUpperCase();
    if (/^\d+$/.test(key) && questions.some((q) => q.qNo === Number(key))) byQNo.set(Number(key), letter);
    else byId.set(key, letter);
  }
  return { byQNo, byId };
}

function answerMapForQuestion(
  parsed: ReturnType<typeof parseAnswers>,
  question: QuestionRow,
): string | undefined {
  return parsed.byQNo.get(question.qNo) ?? parsed.byId.get(String(question.id));
}

function printHelp(): void {
  line(`
${color.bold("考研阅读助手 · 精简 CLI")}

${color.dim("用法")}  kaoyan <命令> [子命令] [参数]

${color.dim("核心命令")}
  doctor                        环境 / 离线库 / LLM 渠道体检
  db stats|verify|path|reset    离线库统计、校验、路径、重置
  passage list|show|search      真题库（68 篇 / 340 题）
  knowledge list|show           方法论知识卡
  method clauses|parse-sentence|assoc-image  方法条款 / 长难句拆解 / 联想图
  agent structure|questions|locate|solve|analyses|records  解析 Agent（结构/审题/定位/解题/历史）
  practice grade|history|batch|reveal|diff  判分 / 批量 / 答案 / 差异
  pipeline run|batch|status|active  五段式解析流水线
  interactive status|step|...   跟我练（逐步取参照、落库）
  wrong list|retry|unmaster     错题本
  insight stats|recommend|batch|save-analysis|problems|recommendation|list|save|remove  错因诊断 / 感悟笔记
  vocab list|lookup|set|image   生词本
  essay list|detail|save|review 作文工坊（草稿 draft-* / 素材 material-*）
  generate create|list|show|practice  AI 出题（命题 / 题集 / 判分）
  retro for|create             复盘定制卷（按错题 + 诊断定制仿真卷）
  ticket list|show|create|reply|close  工单与公告
  admin overview|users|...     管理台（用户/设置/工单/公告）
  channel list|test|bindings|bind|unbind|set-bindings|resolve|self-check  LLM 渠道与角色绑定
  prompt list|show|save        提示词资产（全站 / 个人版本）
  pref get|set                 个人偏好（键值）
  auth me|login|register|logout|...  账号（登录 / 注册 / 找回 / 资料 / 导出 / 注销）
  user list                     用户列表（公开端点）
  stats                         学习统计（正确率/题型/年份/分源）
  export backup|import          全量备份 / 恢复
  llm setup|test|models|route   LLM 渠道配置与调试
  call <router.proc>            调用任意 tRPC 端点（JSON 入参）
  version                       版本号

${color.dim("通用参数")}
  --db <path>        工作库路径（默认 ~/.kaoyan-cli/work.db）
  --seed <path>      种子库（默认 public/offline.db）
  --reset            用种子库重置工作库
  --ephemeral        只在内存中改，退出即丢
  --readonly         只读，不回写
  --user <id|name>   模拟登录用户（默认 1）
  --json             JSON 输出
  --quiet            精简输出
  --no-color         禁用颜色
  --no-llm           不注入 LLM 渠道
  --llm-base <url>   覆盖 Base URL
  --llm-key <key>    覆盖 API Key
  --llm-model <m>    覆盖对话模型
  --llm-image-model <m>
  --llm-protocol <openai|anthropic>
  --config <path>    CLI 配置文件（默认 ~/.kaoyan-cli/config.json）

${color.dim("示例")}
  npm run cli -- doctor
  npm run cli -- passage list --year 2010
  npm run cli -- passage show 2010:1 --questions
  npm run cli -- practice grade 1 --answers 1=A,2=B,3=C,4=D,5=A
  npm run cli -- practice batch --ids 1-10 --official
  npm run cli -- pipeline run 1 --answers 1=A,2=B,3=C,4=D,5=A
  npm run cli -- pipeline batch --ids 1-5 --no-llm --json
  npm run cli -- generate create --topic "AI 与教育" --difficulty medium
  npm run cli -- ticket create --title "题目反馈" --content "..." --kind bug
  npm run cli -- llm setup --base https://api.example.com/v1 --key sk-xxx --model gpt-4o-mini
  npm run cli -- call passage.list --json
`);
}

/** 各顶层命令的组内帮助（`kaoyan <命令> --help` 展示）。 */
const GROUP_HELP: Record<string, string> = {
  doctor: `用法：kaoyan doctor [--check-llm] [--json]\n体检：版本 / 离线库计数 / SQLite 契约 / LLM 渠道。`,
  db: `用法：kaoyan db stats|verify|path|reset\n  stats    离线库各表计数\n  verify   契约校验（68 篇 / 340 题 / 16 卡 / 64 条款）\n  path     打印种子库 / 工作库 / 配置路径\n  reset    用种子库重置工作库（--ephemeral/--readonly 下拒绝）`,
  passage: `用法：kaoyan passage list|show|search\n  list [--year 2010]          真题列表\n  show <id|2010:1> [--questions] [--with-answers]  篇章详情\n  search <关键词>             全文 / 题干搜索`,
  knowledge: `用法：kaoyan knowledge list|show\n  list            方法论知识卡列表\n  show <nodeId>   单卡详情（如 S1）`,
  method: `用法：kaoyan method clauses|parse-sentence|assoc-image\n  clauses                           方法条款列表\n  parse-sentence <句> --ref <id> [--para 1] [--sent 0]   拆句（需 LLM）\n  assoc-image <refId> --kind exam|generated --type scene|vocab  联想图（需 LLM）`,
  agent: `用法：kaoyan agent structure|questions|locate|solve|analyses|records\n  structure <篇目>                        结构分析（需 LLM）\n  questions <篇目>                        审题（需 LLM）\n  locate <篇目> --analysis <文件|@JSON>   定位（需 LLM；可 --from-questions 复用）\n  solve <篇目> --analysis <文件> --locate <文件> [--structure <文件>] [--answers A,B,C]  解题（需 LLM）\n  analyses <篇目> [--kind exam|generated] 历史解析列表\n  records <篇目>                          该篇做题记录\n篇目支持 id 或 year:textNo（如 2010:1）。`,
  practice: `用法：kaoyan practice grade|history|batch|reveal|diff|diffs\n  grade <篇目> --answers 1=A,2=B,...\n  history\n  batch --ids 1-10 --official [--dry-run]\n  reveal <篇目>\n  diff <篇目> --q 3 --ai B --official-answer D [--reason ...]\n  diffs <篇目>`,
  pipeline: `用法：kaoyan pipeline run|batch|status|active|pause|resume|cancel|retry\n  run <篇目> [--answers ...] [--timeout 90] [--no-llm]\n  batch --ids 1-20 [--no-llm]\n  status <jobId> / active <篇目>`,
  interactive: `用法：kaoyan interactive status|step|finish|history\n  status <篇目>\n  step <篇目> --q 1 --stage question|locate|solve\n  finish <篇目> --q 1 --answer A [--qtype detail] [--para 2]\n  history <篇目>`,
  wrong: `用法：kaoyan wrong list|retry|unmaster|remove\n  list [--mastered|--unmastered]\n  retry <id> --answer B\n  unmaster <id>\n  remove <id>`,
  insight: `用法：kaoyan insight stats|summary|review-*|get|analyze|recommend|batch|save-analysis|problems|recommendation|list|save|remove\n  stats / summary / review-queue / review-start <id> / review-done <id>\n  get <id> / analyze <id>（需 LLM）/ recommend [--force]（需 LLM）\n  batch --ids 1,2,3                     批量诊断（需 LLM）\n  save-analysis --wrong <id> [--error-type k] [--root-cause ...] [--suggestion ...]\n  problems [--limit 8]                  针对性习题\n  recommendation                        已缓存的备考建议\n  list [--wrong <id>] / save --content ... / remove --id <id>  感悟笔记`,
  vocab: `用法：kaoyan vocab list|lookup|set|image|remove\n  list [--familiarity 0|1|2]\n  lookup <word> [--context ...] [--passage 1]（需 LLM）\n  set <id> 2 / image <id>（需 LLM）/ remove <id>`,
  essay: `用法：kaoyan essay list|detail|save|review|remove|drafts|materials|draft-*|material-*\n  见 docs/CLI 使用指南.md 5.4 节。`,
  admin: `用法：kaoyan admin overview|users|user|reset-password|reset-recovery|user-data|clear-user|delete-user|settings|set|clause|tickets|ticket-reply|notice|notice-remove\n  危险操作需 --yes。`,
  generate: `用法：kaoyan generate create|list|show|practice\n  create --topic "..." [--difficulty medium] [--focus detail,infer]（需 LLM）\n  list / show <id> / practice <id> --answers ...`,
  ticket: `用法：kaoyan ticket list|show|create|reply|close|notices\n  create --title "..." --content "..." [--kind bug|suggest|question|other]`,
  pref: `用法：kaoyan pref get <key> | pref set <key> <value>`,
  channel: `用法：kaoyan channel list|test|test-image|models|add-model|create|update|remove|bindings|bind|unbind|set-bindings|resolve|self-check\n  test-image --confirm                  实际出图试跑（消耗绘图额度）\n  bindings                              绑定列表（全站 + 个人）\n  bind --role R --channel ID --model M [--effort low|medium|high] [--personal]\n  unbind --role R [--personal]\n  set-bindings --file plan.json [--personal]\n  resolve --role R [--kind chat|image]  角色实际路由（无绑定输出 null）\n  self-check                            渠道连通 + 角色试跑自检`,
  prompt: `用法：kaoyan prompt list|show|save\n  list [--role agent_solver]\n  show <role>\n  save <role> --name "..." [--file prompt.txt] [--content ...] [--personal]`,
  retro: `用法：kaoyan retro for <recordId> | retro create --record <id> [--note ...]（需 LLM）`,
  auth: `用法：kaoyan auth me|site-info|register|login|logout|recovery-question|reset-password|change-password|change-recovery|update-profile|export-data|delete-account\n  logout  退出登录（清本地会话字段；CLI 身份仍由 --user 决定）`,
  user: `用法：kaoyan user list\n公开用户列表（ID / 昵称 / 头像 / 注册时间）。`,
  stats: `用法：kaoyan stats [--json]\n学习统计：正确率 / 题型 / 年份 / 分源。`,
  export: `用法：kaoyan export backup [--out file] | export import <file> [--apply]\n默认预演，--apply 才真正写入。`,
  llm: `用法：kaoyan llm setup|test|models|route|config\n  setup --base <url> --key <key> --model <model> [--image-model ...] [--protocol openai|anthropic]\n  test / models / route / config`,
  call: `用法：kaoyan call <router.proc> [--input '<json>'] [--input-file <path>]\n直接调用任意 tRPC 端点并输出 JSON。`,
};

/* ------------------------------------------------------------------ */
/* doctor / db                                                         */
/* ------------------------------------------------------------------ */

async function doctor(ctx: CliContext, flags: Flags): Promise<number> {
  const expected: Record<string, number> = {
    passages: 68,
    questions: 340,
    knowledge_cards: 16,
    method_clauses: 64,
  };
  const counts: Record<string, number> = {};
  const checks: { name: string; pass: boolean; detail: string }[] = [];
  for (const [name, want] of Object.entries(expected)) {
    const got = ctx.count(name);
    counts[name] = got;
    checks.push({ name, pass: got === want, detail: `${got}/${want}` });
  }
  counts.analyses = ctx.count("analyses");
  counts.users = ctx.count("users");
  counts.channels = ctx.count("channels");
  counts.bindings = ctx.count("bindings");

  const llm = readLlmConfig(flags);
  let llmCheck: Record<string, unknown> | null = null;
  if (flagBool(flags, "check-llm") && llm) {
    llmCheck = await runLlmTest(llm);
    checks.push({
      name: "LLM 连通性",
      pass: Boolean(llmCheck.ok),
      detail: String(llmCheck.ok ? `${llmCheck.model} / ${llmCheck.latencyMs}ms` : llmCheck.error),
    });
  }

  const fatal = checks.filter((c) => !c.pass && c.name in expected).length;
  const result = {
    ok: fatal === 0,
    version: version(ctx.root),
    node: process.version,
    root: ctx.root,
    seedPath: ctx.seedPath,
    workPath: ctx.workPath,
    ephemeral: ctx.ephemeral,
    readonly: ctx.readonly,
    userId: ctx.userId,
    counts,
    llm: llm
      ? {
          baseUrl: llm.baseUrl,
          model: llm.model,
          imageModel: llm.imageModel ?? null,
          protocol: llm.protocol,
          apiKey: maskKey(llm.apiKey),
        }
      : null,
    checks,
    llmCheck,
  };

  if (flagBool(flags, "json")) {
    jsonOut(result);
    return fatal ? 1 : 0;
  }

  section("体检结果");
  kv("版本", result.version);
  kv("Node", result.node);
  kv("种子库", ctx.seedPath);
  kv("工作库", ctx.ephemeral ? "（内存，不落盘）" : ctx.workPath);
  kv("模拟用户", `#${ctx.userId}`);
  line("");
  for (const c of checks) {
    if (c.pass) ok(`${c.name}: ${c.detail}`);
    else fail(`${c.name}: ${c.detail}`);
  }
  line("");
  kv("analyses", counts.analyses);
  kv("channels", counts.channels);
  kv("bindings", counts.bindings);
  if (llm) {
    kv("LLM", `${llm.model} @ ${llm.baseUrl}（${maskKey(llm.apiKey)}）`);
    if (llmCheck) {
      if (llmCheck.ok) ok(`LLM 连通 ${llmCheck.model} / ${llmCheck.latencyMs}ms / ${String(llmCheck.reply).slice(0, 40)}`);
      else fail(`LLM 不通：${String(llmCheck.error)}`);
    } else warn("未做 LLM 连通测试（加 --check-llm）");
  } else {
    warn("未配置 LLM；AI 类命令不可用，本地刷题/判分/统计不受影响");
  }
  return fatal ? 1 : 0;
}

function dbCommand(ctx: CliContext, rest: string[], flags: Flags): number {
  const sub = rest[0] ?? "stats";
  const counts = {
    passages: ctx.count("passages"),
    questions: ctx.count("questions"),
    knowledge_cards: ctx.count("knowledge_cards"),
    method_clauses: ctx.count("method_clauses"),
    analyses: ctx.count("analyses"),
    sentence_analyses: ctx.count("sentence_analyses"),
    practice_records: ctx.count("practice_records"),
    wrong_items: ctx.count("wrong_items"),
    vocab_items: ctx.count("vocab_items"),
    generated_sets: ctx.count("generated_sets"),
    essays: ctx.count("essays"),
    users: ctx.count("users"),
    channels: ctx.count("channels"),
    bindings: ctx.count("bindings"),
  };

  if (sub === "stats") {
    if (flagBool(flags, "json")) jsonOut({ db: ctx.workPath, counts });
    else {
      section("离线库统计");
      for (const [k, v] of Object.entries(counts)) kv(k, v);
    }
    return 0;
  }

  if (sub === "verify") {
    const failures: string[] = [];
    const checks: { name: string; pass: boolean; detail: string }[] = [];
    const expect = (name: string, got: number, want: number) => {
      const pass = got === want;
      checks.push({ name, pass, detail: `${got}/${want}` });
      if (!pass) failures.push(`${name} ${got}/${want}`);
    };
    expect("passages", counts.passages, 68);
    expect("questions", counts.questions, 340);
    expect("knowledge_cards", counts.knowledge_cards, 16);
    expect("method_clauses", counts.method_clauses, 64);

    const perPassage = ctx.all(
      'SELECT p.id, COUNT(q.id) AS c FROM passages p LEFT JOIN questions q ON q.passage_id = p.id GROUP BY p.id HAVING c != 5',
    );
    checks.push({ name: "每篇 5 题", pass: perPassage.length === 0, detail: `异常 ${perPassage.length} 篇` });
    if (perPassage.length) failures.push("每篇 5 题");

    const badOptions = ctx.all(
      "SELECT id, options FROM questions WHERE options IS NULL OR length(options) < 1",
    );
    checks.push({ name: "options 非空", pass: badOptions.length === 0, detail: `异常 ${badOptions.length} 题` });
    if (badOptions.length) failures.push("options 非空");

    const noAnswer = ctx.all("SELECT id FROM questions WHERE answer IS NULL OR answer = ''");
    checks.push({
      name: "官方答案覆盖",
      pass: noAnswer.length === 0,
      detail: `${340 - noAnswer.length}/340`,
    });
    if (noAnswer.length) warn(`${noAnswer.length} 题没有官方答案（判分时会跳过）`);

    const result = { ok: failures.length === 0, db: ctx.workPath, checks, failures };
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section("离线库校验");
      for (const c of checks) (c.pass ? ok : fail)(`${c.name}: ${c.detail}`);
      if (failures.length) fail(`未通过：${failures.join("，")}`);
      else ok("全部通过");
    }
    return failures.length ? 1 : 0;
  }

  throw new Error(`未知 db 子命令：${sub}（可用 stats / verify / path / reset）`);
}

/* ------------------------------------------------------------------ */
/* 内容类                                                              */
/* ------------------------------------------------------------------ */

async function passageCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  if (sub === "list") {
    const all = (await ctx.caller.passage.list()) as PassageListItem[];
    const year = flagNum(flags, "year");
    const list = year ? all.filter((p) => p.year === year) : all;
    if (flagBool(flags, "json")) {
      jsonOut(list);
      return 0;
    }
    section(`真题库${year ? ` · ${year} 年` : ""}（${list.length} 篇）`);
    table(
      ["ID", "年份", "Text", "段数", "校验"],
      list.map((p) => [p.id, p.year, p.textNo, p.paraCount, p.verifyStatus ?? "—"]),
    );
    return 0;
  }

  if (sub === "show") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    if (flagBool(flags, "json")) {
      jsonOut(detail);
      return 0;
    }
    const p = detail.passage;
    section(`${p.year} 年 Text${p.textNo} · #${p.id}`);
    kv("段落", p.paragraphs.length);
    kv("题目", detail.questions.length);
    kv("语料校验", `${p.verifyStatus ?? "—"}${p.verifyNote ? ` · ${p.verifyNote}` : ""}`);
    line("");
    p.paragraphs.forEach((para, i) => {
      line(`  ${color.dim(`[第${i + 1}段]`)} ${para}`);
      line("");
    });
    if (flagBool(flags, "questions") || flagBool(flags, "with-answers")) {
      section("题目");
      for (const q of detail.questions) {
        line(`  ${color.bold(`第${q.qNo}题`)} ${color.dim(`(${Q_TYPE_ZH.get(q.qType) ?? q.qType})`)}`);
        line(`  ${q.stem}`);
        q.options.forEach((opt, i) => line(`    ${"ABCD"[i]}. ${opt}`));
        if (flagBool(flags, "with-answers")) line(`    ${color.green(`答案：${q.answer ?? "（无官方答案）"}`)}`);
        line("");
      }
    }
    return 0;
  }

  if (sub === "search") {
    const keyword = rest[1] ?? "";
    if (!keyword) throw new Error("用法：passage search <关键词>");
    const all = (await ctx.caller.passage.list()) as PassageListItem[];
    const hits: { id: number; year: number; textNo: number; where: string; snippet: string }[] = [];
    for (const item of all) {
      const detail = (await ctx.caller.passage.detail({ id: item.id })) as unknown as PassageDetail;
      const paraHit = detail.passage.paragraphs.findIndex((para) =>
        para.toLowerCase().includes(keyword.toLowerCase()),
      );
      const qHit = detail.questions.find((q) =>
        `${q.stem} ${q.options.join(" ")}`.toLowerCase().includes(keyword.toLowerCase()),
      );
      if (paraHit >= 0) {
        hits.push({
          id: item.id,
          year: item.year,
          textNo: item.textNo,
          where: `第${paraHit + 1}段`,
          snippet: truncate(detail.passage.paragraphs[paraHit], 100),
        });
      } else if (qHit) {
        hits.push({
          id: item.id,
          year: item.year,
          textNo: item.textNo,
          where: `第${qHit.qNo}题`,
          snippet: truncate(qHit.stem, 100),
        });
      }
    }
    if (flagBool(flags, "json")) jsonOut(hits);
    else {
      section(`搜索「${keyword}」：${hits.length} 处`);
      table(
        ["ID", "年份", "Text", "位置", "片段"],
        hits.map((h) => [h.id, h.year, h.textNo, h.where, h.snippet]),
      );
    }
    return 0;
  }

  throw new Error(`未知 passage 子命令：${sub}（可用 list / show / search）`);
}

async function knowledgeCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  if (sub === "list") {
    const rows = (await ctx.caller.knowledge.list()) as Record<string, unknown>[];
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`方法论知识卡（${rows.length}）`);
      table(
        ["节点", "类型", "标题", "英文"],
        rows.map((r) => [r.nodeId, r.kind, r.title, r.titleEn]),
      );
    }
    return 0;
  }
  if (sub === "show") {
    const nodeId = rest[1];
    if (!nodeId) throw new Error("用法：knowledge show <nodeId>");
    const row = await ctx.caller.knowledge.byNode({ nodeId });
    if (!row) throw new Error(`知识卡不存在：${nodeId}`);
    if (flagBool(flags, "json")) jsonOut(row);
    else {
      section(`${row.title}（${row.nodeId}）`);
      for (const p of row.points) line(`  · ${p.zh}${p.en ? ` ${color.dim(`/ ${p.en}`)}` : ""}`);
      if (row.cautions.length) {
        line("");
        line(`  ${color.yellow("注意")}`);
        for (const c of row.cautions) line(`  · ${c.zh}`);
      }
      if (row.vocab.length) {
        line("");
        table(["English", "中文"], row.vocab.map((v) => [v.en, v.zh]));
      }
    }
    return 0;
  }
  throw new Error(`未知 knowledge 子命令：${sub}（可用 list / show）`);
}

async function methodCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "clauses";
  if (sub === "clauses") {
    const rows = (await ctx.caller.method.clauses()) as Record<string, unknown>[];
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`方法条款（${rows.length}）`);
      table(
        ["条款", "域", "标题"],
        rows.map((r) => [r.clauseId, r.domain, r.title]),
      );
    }
    return 0;
  }
  if (sub === "parse-sentence") {
    await ctx.ensureLlm(flags);
    const refId = flagNum(flags, "ref");
    const paraNo = flagNum(flags, "para") ?? 1;
    const sentIdx = flagNum(flags, "sent") ?? 0;
    const sentence = rest[1] ?? flagStr(flags, "text");
    if (refId === undefined || !sentence) {
      throw new Error('用法：method parse-sentence <句子> --ref <passageId> [--para 1] [--sent 0]');
    }
    const result = await ctx.caller.method.parseSentence({ kind: "exam", refId, paraNo, sentIdx, sentence });
    jsonOut(result);
    return 0;
  }
  if (sub === "assoc-image") {
    const ref = rest[1] ?? flagStr(flags, "ref");
    if (!ref || !/^\d+$/.test(ref)) {
      throw new Error("用法：method assoc-image <refId> --kind exam|generated --type scene|vocab");
    }
    const kind = parseKind(flags);
    const type = flagStr(flags, "type");
    if (type !== "scene" && type !== "vocab") {
      throw new Error(`--type 只能是 scene 或 vocab；收到：${type ?? "（空）"}`);
    }
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.method.assocImage({ kind, refId: Number(ref), type });
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section(`联想图 · ${kind} #${ref} · ${type === "scene" ? "场景" : "词汇"}`);
      kv("缓存", result.cached ? "命中" : "新生成");
      kv("说明", result.captionZh || "—");
      kv("配图", `${result.image?.length ?? 0} bytes dataURL`);
      const links = result.links as { label?: string; noteZh?: string }[] | undefined;
      if (Array.isArray(links) && links.length) {
        table(["标签", "说明"], links.map((l) => [l.label ?? "—", truncate(String(l.noteZh ?? ""), 50)]));
      }
    }
    return 0;
  }
  throw new Error(`未知 method 子命令：${sub}（可用 clauses / parse-sentence / assoc-image）`);
}

/* ------------------------------------------------------------------ */
/* 解析 Agent                                                          */
/* ------------------------------------------------------------------ */

async function agentCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "structure";
  const json = flagBool(flags, "json");

  if (sub === "structure") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.agent.analyzeStructure({ passageId: detail.passage.id });
    if (json) jsonOut(result);
    else {
      section(`结构分析 · ${detail.passage.year} 年 Text${detail.passage.textNo}`);
      kv("模型", result.model);
      jsonOut(result.structure);
    }
    return 0;
  }

  if (sub === "questions") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.agent.analyzeQuestions({ passageId: detail.passage.id });
    if (json) jsonOut(result);
    else {
      section(`审题 · ${detail.passage.year} 年 Text${detail.passage.textNo}（${result.items.length} 题）`);
      table(
        ["题号", "题型", "内容"],
        result.items.map((item) => [
          item.qNo ?? "—",
          item.qType ?? "—",
          truncate(JSON.stringify(item), 80),
        ]),
      );
      kv("模型", result.model);
    }
    return 0;
  }

  if (sub === "locate") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    let analysis: Record<string, unknown>[];
    if (flagStr(flags, "analysis") !== undefined) analysis = readItemsArg(flags, "analysis", true);
    else if (flagStr(flags, "from-questions") !== undefined) analysis = readItemsArg(flags, "from-questions", true);
    else {
      throw new Error(
        "缺少审题结果：用 --analysis <文件|@内联JSON>（可直接用 agent questions 的输出），或 --from-questions <文件>",
      );
    }
    if (analysis.length === 0) throw new Error("审题结果为空，无法定位");
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.agent.locate({
      passageId: detail.passage.id,
      questionAnalysis: analysis,
    });
    if (json) jsonOut(result);
    else {
      section(`定位 · ${detail.passage.year} 年 Text${detail.passage.textNo}（${result.items.length} 题）`);
      table(
        ["题号", "定位内容"],
        result.items.map((item) => [item.qNo ?? "—", truncate(JSON.stringify(item), 90)]),
      );
      kv("模型", result.model);
    }
    return 0;
  }

  if (sub === "solve") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    if (flagStr(flags, "analysis") === undefined) {
      throw new Error("缺少 --analysis：先运行 agent questions，或传入审题结果 JSON 文件");
    }
    const analysis = readItemsArg(flags, "analysis", true);
    if (analysis.length === 0) throw new Error("审题结果为空，无法解题");
    const locate = readItemsArg(flags, "locate", true);
    if (locate.length === 0) throw new Error("定位结果为空，无法解题");
    const structure = readObjectArg(flags, "structure");
    const answersRaw = flagStr(flags, "answers");
    const userAnswers = answersRaw ? parseUserAnswersById(answersRaw, detail.questions) : undefined;
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.agent.solve({
      passageId: detail.passage.id,
      questionAnalysis: analysis,
      locateResult: locate,
      structure,
      userAnswers,
    });
    if (json) jsonOut(result);
    else {
      section(`解题 · ${detail.passage.year} 年 Text${detail.passage.textNo}`);
      table(
        ["题号", "AI 答案"],
        result.solved.map((raw) => {
          const item = raw as { qNo?: number; answer?: string };
          return [item.qNo ?? "—", item.answer ?? "—"];
        }),
      );
      kv("复核", result.review?.pass ? "通过" : "留疑");
      if (result.verdicts && Object.keys(result.verdicts).length) {
        const rows = detail.questions
          .filter((q) => String(q.id) in result.verdicts)
          .map((q) => [q.qNo, userAnswers?.[String(q.id)] ?? "—", result.verdicts[String(q.id)] ? "对" : "错"]);
        table(["题号", "我的答案", "判定"], rows);
      }
      kv("模型", result.model);
    }
    return 0;
  }

  if (sub === "analyses") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    const kind = parseKind(flags);
    const rows = await ctx.caller.agent.analysisList({ kind, passageId: detail.passage.id });
    if (json) jsonOut(rows);
    else {
      section(`解析历史 · ${detail.passage.year} 年 Text${detail.passage.textNo} · ${kind}（${rows.length}）`);
      table(
        ["ID", "来源", "模型", "创建时间"],
        rows.map((r) => [r.id, r.source ?? kind, r.modelUsed ?? "—", fmtDate(r.createdAt)]),
      );
    }
    return 0;
  }

  if (sub === "records") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    const rows = await ctx.caller.agent.recordsByPassage({ passageId: detail.passage.id });
    if (json) jsonOut(rows);
    else {
      section(`做题记录 · ${detail.passage.year} 年 Text${detail.passage.textNo}（${rows.length}）`);
      table(
        ["ID", "得分", "用时(秒)", "时间"],
        rows.map((r) => {
          const total = r.verdicts ? Object.keys(r.verdicts).length : 0;
          const correct = r.verdicts ? Object.values(r.verdicts).filter(Boolean).length : 0;
          return [r.id, `${correct}/${total}`, r.durationSec ?? "—", fmtDate(r.createdAt)];
        }),
      );
    }
    return 0;
  }

  throw new Error(`未知 agent 子命令：${sub}（可用 structure / questions / locate / solve / analyses / records）`);
}

/* ------------------------------------------------------------------ */
/* 练习 / 流水线                                                       */
/* ------------------------------------------------------------------ */

interface GradeOutcome {
  answers: Record<string, string>;
  verdicts: Record<string, boolean>;
  rows: (string | number | boolean)[][];
  skipped: number[];
  scored: number;
  correct: number;
}

function gradePassage(detail: PassageDetail, raw: string): GradeOutcome {
  const parsed = parseAnswers(raw, detail.questions);
  const answers: Record<string, string> = {};
  const verdicts: Record<string, boolean> = {};
  const rows: (string | number | boolean)[][] = [];
  const skipped: number[] = [];
  let scored = 0;
  let correct = 0;

  for (const q of detail.questions) {
    const mine = answerMapForQuestion(parsed, q);
    if (!mine) continue;
    answers[String(q.id)] = mine;
    if (!q.answer) {
      skipped.push(q.qNo);
      rows.push([q.qNo, mine, "—", "跳过（无官方答案）"]);
      continue;
    }
    const good = mine === q.answer;
    verdicts[String(q.id)] = good;
    scored++;
    if (good) correct++;
    rows.push([q.qNo, mine, q.answer, good ? "对" : "错"]);
  }
  if (Object.keys(answers).length === 0) throw new Error("没有可判分的作答（题号或答案格式不对）");
  return { answers, verdicts, rows, skipped, scored, correct };
}

async function practiceCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "history";
  if (sub === "grade") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    const raw = flagStr(flags, "answers");
    if (!raw) throw new Error("用法：practice grade <passageId> --answers 1=A,2=B,3=C,4=D,5=A");
    const { answers, verdicts, rows, skipped, scored, correct } = gradePassage(detail, raw);

    await ctx.caller.agent.saveResult({
      kind: "exam",
      passageId: detail.passage.id,
      payload: {},
      modelUsed: "cli",
      answers,
      verdicts,
      durationSec: flagNum(flags, "duration"),
      skipAnalysis: true,
    });

    const result = {
      ok: true,
      passageId: detail.passage.id,
      title: `${detail.passage.year} 年 Text${detail.passage.textNo}`,
      total: detail.questions.length,
      answered: Object.keys(answers).length,
      scored,
      correct,
      accuracy: scored ? Math.round((correct / scored) * 100) : 0,
      skipped,
      rows,
    };
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section(`${result.title} · 判分`);
      table(["题号", "我的答案", "官方答案", "结果"], rows);
      line("");
      kv("作答", `${result.answered}/${result.total}`);
      kv("可判分", scored);
      kv("正确", `${correct}/${scored}`);
      kv("正确率", `${result.accuracy}%`);
      if (skipped.length) warn(`无官方答案跳过：第 ${skipped.join("、")} 题`);
      ok("已写入练习记录，错题会自动进入错题本");
    }
    return 0;
  }

  if (sub === "history") {
    const rows = (await ctx.caller.agent.history()) as Record<string, unknown>[];
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`练习历史（${rows.length}）`);
      table(
        ["ID", "来源", "内容", "正确", "总题", "用时", "时间"],
        rows.map((r) => [
          r.id,
          r.source,
          r.title,
          r.correct,
          r.total,
          r.durationSec ? `${r.durationSec}s` : "—",
          fmtDate(r.createdAt),
        ]),
      );
    }
    return 0;
  }

  if (sub === "batch") {
    const ids = parseIdRange(flags, ctx);
    const official = flagBool(flags, "official");
    const answersFile = flagStr(flags, "answers-file");
    if (!official && !answersFile) {
      throw new Error(
        "用法：practice batch --ids 1-10 --official\n" +
          "  或：practice batch --ids 1-10 --answers-file answers.json\n" +
          "  answers.json 形如 {\"1\":\"1=B,2=A,3=D,4=A,5=B\", \"2010:2\":\"1=C\"}",
      );
    }
    let mapping: Record<string, string> = {};
    if (answersFile) {
      const raw = readJsonFile(answersFile);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("--answers-file 需要 JSON 对象（篇目 → 答案串）");
      }
      mapping = Object.fromEntries(Object.entries(raw as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
    }

    const dryRun = flagBool(flags, "dry-run");
    const json = flagBool(flags, "json");
    const rows: (string | number)[][] = [];
    const results: Record<string, unknown>[] = [];
    let errors = 0;
    let skippedPassages = 0;
    let totalScored = 0;
    let totalCorrect = 0;

    for (const id of ids) {
      let detail: PassageDetail;
      try {
        detail = await getPassage(ctx, String(id));
      } catch (error) {
        errors++;
        rows.push([id, "—", "—", "—", "—", "失败", truncate(errText(error), 40)]);
        results.push({ passageId: id, ok: false, error: errText(error) });
        continue;
      }
      const ref = String(detail.passage.id);
      const alias = `${detail.passage.year}:${detail.passage.textNo}`;
      const raw = official
        ? detail.questions
            .filter((q) => q.answer)
            .map((q) => `${q.qNo}=${q.answer}`)
            .join(",")
        : (mapping[ref] ?? mapping[alias]);
      if (!raw) {
        skippedPassages++;
        rows.push([id, alias, "—", "—", "—", "跳过", official ? "无官方答案" : "未提供答案"]);
        results.push({ passageId: id, title: alias, ok: true, skipped: true });
        continue;
      }

      try {
        const { answers, verdicts, scored, correct } = gradePassage(detail, raw);
        if (!dryRun) {
          await ctx.caller.agent.saveResult({
            kind: "exam",
            passageId: detail.passage.id,
            payload: {},
            modelUsed: "cli-batch",
            answers,
            verdicts,
            skipAnalysis: true,
          });
        }
        totalScored += scored;
        totalCorrect += correct;
        rows.push([
          id,
          alias,
          Object.keys(answers).length,
          scored,
          `${correct}/${scored}`,
          dryRun ? "演练" : "已写入",
          scored ? `${Math.round((correct / scored) * 100)}%` : "—",
        ]);
        results.push({
          passageId: detail.passage.id,
          title: alias,
          ok: true,
          answered: Object.keys(answers).length,
          scored,
          correct,
          accuracy: scored ? Math.round((correct / scored) * 100) : 0,
        });
      } catch (error) {
        errors++;
        rows.push([id, alias, "—", "—", "—", "失败", truncate(errText(error), 40)]);
        results.push({ passageId: detail.passage.id, title: alias, ok: false, error: errText(error) });
      }
    }

    const summary = {
      ok: errors === 0,
      mode: official ? "official" : "answers-file",
      dryRun,
      requested: ids.length,
      saved: results.filter((r) => r.ok && !r.skipped).length,
      skipped: skippedPassages,
      failed: errors,
      scored: totalScored,
      correct: totalCorrect,
      accuracy: totalScored ? Math.round((totalCorrect / totalScored) * 100) : 0,
      passages: results,
    };
    if (json) jsonOut(summary);
    else {
      section(`批量判分（${ids.length} 篇）`);
      table(["ID", "篇目", "作答", "可判分", "正确", "状态", "正确率"], rows);
      line("");
      kv("写入练习", `${summary.saved} 篇`);
      kv("跳过", `${summary.skipped} 篇`);
      kv("失败", `${summary.failed} 篇`);
      kv("合计正确率", `${summary.accuracy}%（${totalCorrect}/${totalScored}）`);
      if (dryRun) warn("演练模式：未写入任何练习记录");
    }
    return errors === 0 ? 0 : 1;
  }

  if (sub === "reveal") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    const result = (await ctx.caller.agent.revealOfficialAnswers({
      kind: "exam",
      refId: detail.passage.id,
    })) as { items: { qNo: number; official: string | null }[] };
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section(`${detail.passage.year} 年 Text${detail.passage.textNo} · 官方答案`);
      table(
        ["题号", "官方"],
        result.items.map((i) => [i.qNo, i.official ?? "—"]),
      );
    }
    return 0;
  }

  if (sub === "diffs") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    const rows = (await ctx.caller.agent.diffStatus({
      kind: "exam",
      refId: detail.passage.id,
    })) as Record<string, unknown>[];
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`差异分析缓存 · #${detail.passage.id}（${rows.length}）`);
      table(
        ["题", "AI", "官方", "根因", "模型", "时间"],
        rows.map((r) => [
          r.qNo,
          r.aiAnswer,
          r.officialAnswer,
          r.rootCause,
          truncate(String(r.modelUsed ?? "—"), 20),
          fmtDate(r.createdAt),
        ]),
      );
    }
    return 0;
  }

  if (sub === "diff") {
    await ctx.ensureLlm(flags);
    const detail = await getPassage(ctx, rest[1] ?? "");
    const qNo = flagNum(flags, "q") ?? 1;
    const ai = (flagStr(flags, "ai") ?? "").toUpperCase();
    const official = (flagStr(flags, "official-answer") ?? flagStr(flags, "answer-official") ?? "").toUpperCase();
    if (!/^[A-D]$/.test(ai) || !/^[A-D]$/.test(official)) {
      throw new Error("用法：practice diff <passageId> --q 1 --ai B --official-answer A [--reason '<AI 理由>']");
    }
    const result = await ctx.caller.agent.diffAnalysis({
      kind: "exam",
      refId: detail.passage.id,
      qNo,
      aiAnswer: ai as "A" | "B" | "C" | "D",
      officialAnswer: official as "A" | "B" | "C" | "D",
      aiReasoning: flagStr(flags, "reason") ?? "",
    });
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      const diff = (result as { diff: Record<string, unknown>; cached?: boolean }).diff;
      section(`第 ${qNo} 题 · AI ${ai} vs 官方 ${official}`);
      kv("根因", diff.rootCause);
      kv("AI 逻辑", diff.aiReasoning || "—");
      kv("官方逻辑", diff.officialLogic || "—");
      kv("给你的话", diff.userTakeaway || "—");
      kv("缓存", (result as { cached?: boolean }).cached ? "命中" : "新生成");
    }
    return 0;
  }

  throw new Error(`未知 practice 子命令：${sub}（可用 grade / history / batch / reveal / diff / diffs）`);
}

/* ------------------------------------------------------------------ */
/* AI 出题                                                             */
/* ------------------------------------------------------------------ */

function parseQNoAnswers(raw: string): Record<string, string> {
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error("答案为空");
  const out: Record<string, string> = {};
  const pairs = parts.some((p) => p.includes("=") || p.includes(":"));
  if (!pairs) {
    parts.forEach((value, i) => {
      const letter = value.toUpperCase();
      if (!/^[A-D]$/.test(letter)) throw new Error(`第 ${i + 1} 个答案不是 A-D：${value}`);
      out[String(i + 1)] = letter;
    });
    return out;
  }
  for (const part of parts) {
    const m = part.match(/^(\d+)[=:]([A-Da-d])$/);
    if (!m) throw new Error(`答案对格式应为 题号=A，例如 1=A；收到：${part}`);
    out[m[1]] = m[2].toUpperCase();
  }
  return out;
}

async function generateCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  const json = flagBool(flags, "json");

  if (sub === "create") {
    await ctx.ensureLlm(flags);
    const topic = (flagStr(flags, "topic") ?? rest.slice(1).join(" ")).trim();
    if (!topic) throw new Error("用法：generate create --topic <话题> [--difficulty easy|medium|hard] [--focus 题型,题型]");
    const difficulty = (flagStr(flags, "difficulty") ?? "medium") as "easy" | "medium" | "hard";
    if (!["easy", "medium", "hard"].includes(difficulty)) {
      throw new Error("--difficulty 只能是 easy / medium / hard");
    }
    const focusTypes = (flagStr(flags, "focus") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const result = (await ctx.caller.agent.generate({ topic, difficulty, focusTypes })) as {
      id: number;
      set: Record<string, unknown>;
      model: string;
      reused: boolean;
    };
    if (json) jsonOut(result);
    else {
      ok(`已生成题集 #${result.id}（${difficulty}${result.reused ? "，复用缓存" : ""}）`);
      kv("模型", result.model);
      const qs = (result.set.questions ?? []) as { qNo: number; stem: string }[];
      table(
        ["题", "题干"],
        qs.map((q) => [q.qNo, truncate(q.stem, 50)]),
      );
    }
    return 0;
  }

  if (sub === "list") {
    const rows = (await ctx.caller.agent.generatedList()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`AI 题集（${rows.length}）`);
      table(
        ["ID", "话题", "难度", "模型", "时间"],
        rows.map((r) => [r.id, truncate(String(r.topic), 30), r.difficulty, r.modelUsed, fmtDate(r.createdAt)]),
      );
    }
    return 0;
  }

  if (sub === "show") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：generate show <id>");
    const row = (await ctx.caller.agent.generatedDetail({ id })) as Record<string, unknown>;
    if (json) jsonOut(row);
    else {
      const set = (row.payload ?? {}) as Record<string, unknown>;
      section(`AI 题集 #${id} · ${row.topic}`);
      kv("难度", row.difficulty);
      kv("模型", row.modelUsed);
      const paragraphs = (set.paragraphs ?? []) as string[];
      paragraphs.forEach((p, i) => line(`\n  ${color.dim(`[${i + 1}]`)} ${p}`));
      const qs = (set.questions ?? []) as {
        qNo: number;
        stem: string;
        qType: string;
        options: string[];
        answer: string;
      }[];
      if (qs.length) {
        line("");
        table(
          ["题", "题型", "题干", "答案"],
          qs.map((q) => [q.qNo, Q_TYPE_ZH.get(q.qType) ?? q.qType, truncate(q.stem, 40), q.answer]),
        );
      }
    }
    return 0;
  }

  if (sub === "practice") {
    const id = Number(rest[1]);
    const raw = flagStr(flags, "answers");
    if (!Number.isFinite(id) || !raw) {
      throw new Error("用法：generate practice <id> --answers 1=A,2=B,3=C,4=D [--duration 300]");
    }
    const answers = parseQNoAnswers(raw);
    const result = (await ctx.caller.agent.generatedPractice({
      generatedId: id,
      answers,
      durationSec: flagNum(flags, "duration"),
    })) as {
      verdicts: Record<string, boolean>;
      score: number;
      total: number;
      answerKey: { qNo: number; answer: string }[];
    };
    if (json) jsonOut(result);
    else {
      section(`AI 题集 #${id} · 判分`);
      table(
        ["题", "我的答案", "正确答案", "结果"],
        Object.keys(answers)
          .map(Number)
          .sort((a, b) => a - b)
          .map((qNo) => {
            const key = result.answerKey.find((k) => k.qNo === qNo);
            return [
              qNo,
              answers[String(qNo)],
              key?.answer ?? "—",
              key ? (answers[String(qNo)] === key.answer ? "对" : "错") : "—",
            ];
          }),
      );
      line("");
      kv("得分", `${result.score}/${result.total}`);
      ok("已写入练习记录，错题自动进入错题本");
    }
    return 0;
  }

  throw new Error(`未知 generate 子命令：${sub}（可用 create / list / show / practice）`);
}

async function pipelineCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "run";
  const json = flagBool(flags, "json");

  if (sub === "run") {
    // 离线库自带 analyses 缓存时无需 LLM；有配置则注入，没有就让未缓存篇目自然失败
    const llm = readLlmConfig(flags);
    if (llm) await applyLlm(ctx, llm);
    else warn("未配置 LLM：只能跑已有解析缓存的篇目（其余会在任务错误里提示）");
    const detail = await getPassage(ctx, rest[1] ?? "");
    const raw = flagStr(flags, "answers");
    let answers: Record<string, string> | undefined;
    if (raw) {
      const parsed = parseAnswers(raw, detail.questions);
      answers = {};
      for (const q of detail.questions) {
        const mine = answerMapForQuestion(parsed, q);
        if (mine) answers[String(q.id)] = mine;
      }
    }

    const started = await ctx.caller.agent.startPipeline({
      kind: "exam",
      refId: detail.passage.id,
      answers,
    });
    const jobId = started.jobId;
    if (flagBool(flags, "no-wait") || json) {
      if (json && !flagBool(flags, "no-wait")) {
        // --json 仍等待完成，输出完整任务
      } else {
        jsonOut({ jobId, reused: started.reused, status: "started" });
        return 0;
      }
    }

    const timeoutMs = (flagNum(flags, "timeout") ?? 1500) * 1000;
    const start = Date.now();
    let lastStage = "";
    let finalJob: Record<string, unknown> | null = null;
    let timedOut = false;

    for (;;) {
      const job = (await ctx.caller.agent.pipelineStatus({ id: jobId })) as unknown as Record<string, unknown>;
      const stage = String(job.stage ?? "");
      if (stage && stage !== lastStage) {
        lastStage = stage;
        if (!json) line(`  ${color.cyan("›")} ${stage}`);
      }
      if (job.status === "paused") {
        await ctx.caller.agent.resumePipeline({ id: jobId });
      }
      if (job.status !== "running" && job.status !== "paused") {
        finalJob = job;
        break;
      }
      if (Date.now() - start > timeoutMs) {
        timedOut = true;
        finalJob = job;
        break;
      }
      await sleep(1500);
    }

    if (json) {
      jsonOut({ timedOut, job: finalJob });
      return finalJob?.status === "done" ? 0 : 1;
    }
    if (!finalJob) return 1;

    section("流水线完成");
    kv("任务", `#${jobId}`);
    kv("状态", String(finalJob.status));
    kv("阶段", String(finalJob.stage ?? "—"));
    if (finalJob.errorMsg) fail(String(finalJob.errorMsg));
    const payload = (finalJob.payload ?? {}) as Record<string, unknown>;
    const structure = payload.structure as { pattern?: string; gist?: string } | undefined;
    if (structure) {
      line("");
      kv("篇章模式", structure.pattern ?? "—");
      kv("主旨", structure.gist ?? "—");
    }
    const solved = payload.solved as { qNo: number; answer?: string }[] | undefined;
    const official = payload.officialAnswers as
      | { qNo: number; official?: string | null; ai?: string | null }[]
      | undefined;
    if (solved?.length) {
      line("");
      section("答案");
      table(
        ["题号", "AI", "官方"],
        solved.map((s) => [
          s.qNo,
          s.answer ?? "—",
          official?.find((o) => o.qNo === s.qNo)?.official ?? "—",
        ]),
      );
    }
    const review = payload.review as { pass?: boolean; comment?: string } | undefined;
    if (review) {
      line("");
      kv("复核", review.pass ? "通过" : "有异议");
      if (review.comment) kv("总评", review.comment);
    }
    if (timedOut) warn("等待超时，任务可能仍在后台；重启进程会丢失内存任务，请重跑或增大 --timeout");
    return finalJob.status === "done" ? 0 : 1;
  }

  if (sub === "batch") {
    const ids = parseIdRange(flags, ctx);
    const llm = readLlmConfig(flags);
    if (llm) await applyLlm(ctx, llm);
    else warn("未配置 LLM：只能跑已有解析缓存的篇目（未缓存篇目会以任务错误收场）");
    const timeoutMs = (flagNum(flags, "timeout") ?? 300) * 1000;
    const rows: (string | number)[][] = [];
    const results: Record<string, unknown>[] = [];
    let errors = 0;
    let timedOut = 0;

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      let detail: PassageDetail;
      try {
        detail = await getPassage(ctx, String(id));
      } catch (error) {
        errors++;
        rows.push([id, "—", "失败", "—", "—", truncate(errText(error), 40)]);
        results.push({ passageId: id, ok: false, error: errText(error) });
        continue;
      }
      const title = `${detail.passage.year} 年 Text${detail.passage.textNo}`;
      if (!json) line(`  ${color.cyan("›")} [${i + 1}/${ids.length}] ${title}`);

      const startedAt = Date.now();
      try {
        const started = await ctx.caller.agent.startPipeline({ kind: "exam", refId: detail.passage.id });
        let job = (await ctx.caller.agent.pipelineStatus({
          id: started.jobId,
        })) as unknown as Record<string, unknown>;
        let over = false;
        while (job.status === "running" || job.status === "paused") {
          if (job.status === "paused") {
            await ctx.caller.agent.resumePipeline({ id: started.jobId });
          }
          if (Date.now() - startedAt > timeoutMs) {
            over = true;
            break;
          }
          await sleep(1500);
          job = (await ctx.caller.agent.pipelineStatus({ id: started.jobId })) as unknown as Record<string, unknown>;
        }
        const elapsed = Math.round((Date.now() - startedAt) / 1000);
        const good = !over && job.status === "done";
        if (over) timedOut++;
        if (!good) errors++;
        rows.push([
          id,
          title,
          over ? "超时" : String(job.status),
          `${elapsed}s`,
          over ? "—" : String(job.stage ?? "—"),
          truncate(String(job.errorMsg ?? "—"), 40),
        ]);
        results.push({
          passageId: detail.passage.id,
          title,
          ok: good,
          jobId: started.jobId,
          reused: started.reused,
          status: over ? "timeout" : job.status,
          stage: job.stage ?? null,
          elapsedSec: elapsed,
          error: job.errorMsg ?? null,
        });
      } catch (error) {
        errors++;
        rows.push([id, title, "失败", "—", "—", truncate(errText(error), 40)]);
        results.push({ passageId: detail.passage.id, title, ok: false, error: errText(error) });
      }
    }

    const summary = {
      ok: errors === 0,
      requested: ids.length,
      done: results.filter((r) => r.ok).length,
      failed: errors,
      timedOut,
      passages: results,
    };
    if (json) jsonOut(summary);
    else {
      section(`批量流水线（${ids.length} 篇）`);
      table(["ID", "篇目", "状态", "耗时", "阶段", "错误"], rows);
      line("");
      kv("完成", `${summary.done} 篇`);
      kv("失败", `${summary.failed} 篇`);
      if (timedOut) warn(`${timedOut} 篇等待超时（任务可能仍在后台；重启进程会丢失内存任务）`);
    }
    return errors === 0 ? 0 : 1;
  }

  if (sub === "status") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：pipeline status <jobId>");
    const job = await ctx.caller.agent.pipelineStatus({ id });
    if (json) jsonOut(job);
    else printJob(job as unknown as Record<string, unknown>);
    return 0;
  }

  if (sub === "active") {
    const detail = await getPassage(ctx, rest[1] ?? "");
    const job = await ctx.caller.agent.activeJob({ kind: "exam", refId: detail.passage.id });
    if (json) jsonOut(job);
    else if (!job) line("  没有任务");
    else printJob(job as unknown as Record<string, unknown>);
    return 0;
  }

  const id = Number(rest[1]);
  if (!Number.isFinite(id)) throw new Error(`用法：pipeline ${sub} <jobId>`);
  const map: Record<string, () => Promise<unknown>> = {
    pause: () => ctx.caller.agent.pausePipeline({ id }),
    resume: () => ctx.caller.agent.resumePipeline({ id }),
    cancel: () => ctx.caller.agent.cancelPipeline({ id }),
    retry: () => ctx.caller.agent.retryPipeline({ id }),
  };
  const action = map[sub];
  if (!action) throw new Error(`未知 pipeline 子命令：${sub}（可用 run/batch/status/active/pause/resume/cancel/retry）`);
  const result = await action();
  if (json) jsonOut(result);
  else ok(`${sub} 成功（任务 #${id}）`);
  return 0;
}

function printJob(job: Record<string, unknown>): void {
  section(`任务 #${String(job.id)}`);
  kv("状态", String(job.status));
  kv("阶段", String(job.stage ?? "—"));
  kv("错误", String(job.errorMsg ?? "—"));
  const stages = job.stages as { stage: string; status: string; elapsedMs?: number; error?: string }[] | undefined;
  if (stages?.length) {
    table(
      ["阶段", "状态", "耗时", "错误"],
      stages.map((s) => [s.stage, s.status, s.elapsedMs ? `${Math.round(s.elapsedMs / 1000)}s` : "—", s.error ?? "—"]),
    );
  }
}

async function interactiveCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "status";
  const detail = await getPassage(ctx, rest[1] ?? "");
  const refId = detail.passage.id;

  if (sub === "status") {
    const result = await ctx.caller.interactive.availability({ kind: "exam", refId });
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section(`跟我练 · ${detail.passage.year} 年 Text${detail.passage.textNo}`);
      kv("可开始", result.ready ? "是" : "否（先跑一次解析）");
      kv("题目数", result.qCount);
    }
    return 0;
  }

  const qNo = flagNum(flags, "q") ?? 1;
  if (sub === "step") {
    const stage = flagStr(flags, "stage") ?? "question";
    const fn =
      stage === "locate"
        ? ctx.caller.interactive.stepLocate
        : stage === "solve"
          ? ctx.caller.interactive.stepSolve
          : ctx.caller.interactive.stepQuestion;
    const result = await fn({ kind: "exam", refId, qNo });
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section(`第 ${qNo} 题 · ${stage}`);
      jsonOut(result);
    }
    return 0;
  }

  if (sub === "finish") {
    const answer = (flagStr(flags, "answer") ?? "").toUpperCase();
    if (!/^[A-D]$/.test(answer)) throw new Error("用法：interactive finish <passageId> --q 1 --answer A [--qtype detail] [--para 2] [--reflection ...]");
    const score = {
      question: flagBool(flags, "score-question"),
      locate: flagBool(flags, "score-locate"),
      solve: flagBool(flags, "score-solve"),
    };
    const result = await ctx.caller.interactive.finish({
      kind: "exam",
      refId,
      qNo,
      myQType: flagStr(flags, "qtype") ?? "",
      myParaNo: flagNum(flags, "para") ?? null,
      myAnswer: answer as "A" | "B" | "C" | "D",
      myReflection: flagStr(flags, "reflection") ?? "",
      score,
    });
    if (flagBool(flags, "json")) jsonOut(result);
    else ok(`已记录：第 ${qNo} 题 ${answer}（${result.correct ? "正确" : "错误"}）`);
    return 0;
  }

  if (sub === "history") {
    const rows = await ctx.caller.interactive.history({ kind: "exam", refId });
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`跟我练历史 · #${refId}（${rows.length}）`);
      table(
        ["ID", "题", "我的答案", "正确", "时间"],
        rows.map((r) => [r.id, r.qNo, r.myAnswer, r.correct, fmtDate(r.createdAt)]),
      );
    }
    return 0;
  }

  throw new Error(`未知 interactive 子命令：${sub}（可用 status / step / finish / history）`);
}

/* ------------------------------------------------------------------ */
/* 错题 / 洞察 / 生词 / 作文                                            */
/* ------------------------------------------------------------------ */

async function wrongCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  if (sub === "list") {
    const mastered = flagBool(flags, "mastered")
      ? true
      : flagBool(flags, "unmastered")
        ? false
        : undefined;
    const rows = (await ctx.caller.wrong.list(
      mastered === undefined ? undefined : { mastered },
    )) as Record<string, unknown>[];
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`错题本（${rows.length}）`);
      table(
        ["ID", "题号", "题型", "原文", "掌握", "次数", "题干"],
        rows.map((r) => [
          r.id,
          r.qNo,
          Q_TYPE_ZH.get(String(r.qType)) ?? r.qType,
          r.year ? `${r.year} T${r.textNo}` : "AI 生题",
          r.mastered,
          r.attempts,
          truncate(String(r.stem), 50),
        ]),
      );
    }
    return 0;
  }
  const id = Number(rest[1]);
  if (!Number.isFinite(id)) throw new Error(`用法：wrong ${sub} <id>`);
  if (sub === "retry") {
    const answer = (flagStr(flags, "answer") ?? "").toUpperCase();
    if (!/^[A-D]$/.test(answer)) throw new Error("用法：wrong retry <id> --answer A");
    const result = await ctx.caller.wrong.retry({ id, answer: answer as "A" | "B" | "C" | "D" });
    if (flagBool(flags, "json")) jsonOut(result);
    else (result.ok ? ok : fail)(`${result.ok ? "重练正确" : "重练仍错"}，官方答案 ${result.correctAnswer}`);
    return 0;
  }
  if (sub === "unmaster") {
    const result = await ctx.caller.wrong.unmaster({ id });
    if (flagBool(flags, "json")) jsonOut(result);
    else ok("已标记未掌握");
    return 0;
  }
  if (sub === "remove") {
    const result = await ctx.caller.wrong.remove({ id });
    if (flagBool(flags, "json")) jsonOut(result);
    else ok("已删除");
    return 0;
  }
  throw new Error(`未知 wrong 子命令：${sub}（可用 list / retry / unmaster / remove）`);
}

async function insightCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "stats";
  const json = flagBool(flags, "json");

  if (sub === "stats") {
    const result = (await ctx.caller.insight.errorTypeStats()) as Record<string, unknown>;
    if (json) jsonOut(result);
    else {
      section("错因统计");
      jsonOut(result);
    }
    return 0;
  }
  if (sub === "summary") {
    const result = await ctx.caller.insight.insightSummary();
    jsonOut(result);
    return 0;
  }
  if (sub === "recommend") {
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.insight.recommend({ force: flagBool(flags, "force") });
    if (json) jsonOut(result);
    else {
      section("备考建议");
      jsonOut(result);
    }
    return 0;
  }
  if (sub === "review-queue") {
    const result = await ctx.caller.insight.reviewQueue();
    if (json) jsonOut(result);
    else {
      section(`今日待复习（${result.dueCount} / 已排期 ${result.scheduledCount}）`);
      table(
        ["ID", "题号", "题型", "阶段", "到期"],
        result.due.map((r) => [r.id, r.qNo, ERROR_TYPE_ZH.get(r.errorType) ?? r.errorType ?? "—", r.reviewStage, fmtDate(r.nextReviewAt)]),
      );
    }
    return 0;
  }

  if (sub === "batch") {
    const spec = flagStr(flags, "ids");
    if (!spec) throw new Error("用法：insight batch --ids 1,2,3（最多 50 题）");
    const wrongIds = parseIdList(spec, 50);
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.insight.analyzeBatch({ wrongIds });
    if (json) jsonOut(result);
    else {
      section(`批量诊断 · ${result.okCount}/${result.results.length} 成功`);
      table(
        ["错题ID", "结果", "说明"],
        result.results.map((r) => [r.wrongId, r.ok ? "成功" : "失败", r.error ?? "—"]),
      );
    }
    return result.results.every((r) => r.ok) ? 0 : 1;
  }

  if (sub === "save-analysis") {
    const wrongId = flagNum(flags, "wrong");
    if (wrongId === undefined) {
      throw new Error(
        "用法：insight save-analysis --wrong <wrongId> [--error-type k] [--root-cause ...] [--suggestion ...]",
      );
    }
    const errorType = flagStr(flags, "error-type");
    if (errorType !== undefined && !ERROR_TYPE_ZH.has(errorType)) {
      throw new Error(`未知错误类型：${errorType}（可用 ${[...ERROR_TYPE_ZH.keys()].join(" / ")}）`);
    }
    const result = await ctx.caller.insight.saveAnalysis({
      wrongId,
      errorType,
      rootCause: flagStr(flags, "root-cause"),
      suggestion: flagStr(flags, "suggestion"),
    });
    if (json) jsonOut(result);
    else ok(`诊断书已保存（错题 #${wrongId}）`);
    return 0;
  }

  if (sub === "problems") {
    const limit = flagNum(flags, "limit") ?? 8;
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
      throw new Error("--limit 须为 1-20 的整数");
    }
    const result = await ctx.caller.insight.practiceProblems({ limit });
    if (json) jsonOut(result);
    else {
      section(`针对性习题（${result.items.length}）`);
      table(
        ["题目ID", "篇目", "题号", "题型", "题干"],
        result.items.map((r) => [
          r.questionId,
          r.year ? `${r.year} Text${r.textNo}` : `#${r.passageId}`,
          r.qNo,
          r.qType,
          truncate(r.stem, 60),
        ]),
      );
    }
    return 0;
  }

  if (sub === "recommendation") {
    const result = (await ctx.caller.insight.getRecommendation()) as Record<string, unknown> | null;
    if (json) jsonOut(result);
    else if (!result) warn("暂无备考建议缓存（先运行 insight recommend）");
    else {
      section("备考建议（缓存）");
      kv("标题", result.headline ?? "—");
      kv("建议", result.advice ?? "—");
      kv("重点题型", Array.isArray(result.focusTypes) ? result.focusTypes.join(" / ") : "—");
      kv("更新", fmtDate(result.updatedAt));
    }
    return 0;
  }

  if (sub === "list") {
    const wrongId = flagNum(flags, "wrong");
    const rows = await ctx.caller.insight.insightList(wrongId === undefined ? undefined : { wrongId });
    if (json) jsonOut(rows);
    else {
      section(`感悟笔记（${rows.length}）`);
      table(
        ["ID", "错题", "错因", "状态", "内容", "更新"],
        rows.map((r) => [
          r.id,
          r.wrongId ?? "—",
          r.errorType || "—",
          r.status === "understood" ? "已想通" : "待复习",
          truncate(r.content, 50),
          fmtDate(r.updatedAt),
        ]),
      );
    }
    return 0;
  }

  if (sub === "save") {
    const content = flagStr(flags, "content");
    if (!content || !content.trim()) {
      throw new Error(
        '用法：insight save --content "..." [--wrong <id>] [--id <id>] [--status attention|understood] [--error-type k]',
      );
    }
    const statusRaw = flagStr(flags, "status") ?? "attention";
    if (statusRaw !== "attention" && statusRaw !== "understood") {
      throw new Error(`--status 只能是 attention 或 understood；收到：${statusRaw}`);
    }
    const errorType = flagStr(flags, "error-type") ?? "";
    if (errorType && !ERROR_TYPE_ZH.has(errorType)) {
      throw new Error(`未知错误类型：${errorType}（可用 ${[...ERROR_TYPE_ZH.keys()].join(" / ")}）`);
    }
    const result = await ctx.caller.insight.insightSave({
      id: flagNum(flags, "id"),
      wrongId: flagNum(flags, "wrong"),
      errorType,
      content,
      status: statusRaw,
    });
    if (json) jsonOut(result);
    else ok(`感悟已保存 #${result.id}`);
    return 0;
  }

  if (sub === "remove") {
    const id = flagNum(flags, "id") ?? (rest[1] !== undefined ? Number(rest[1]) : undefined);
    if (id === undefined || !Number.isFinite(id)) {
      throw new Error("用法：insight remove --id <id>");
    }
    const result = await ctx.caller.insight.insightRemove({ id });
    if (json) jsonOut(result);
    else ok(`感悟 #${id} 已删除`);
    return 0;
  }

  const wrongId = Number(rest[1]);
  if (!Number.isFinite(wrongId)) throw new Error(`用法：insight ${sub} <wrongId>`);
  if (sub === "get") {
    const result = await ctx.caller.insight.getAnalysis({ wrongId });
    jsonOut(result);
    return 0;
  }
  if (sub === "analyze") {
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.insight.analyze({ wrongId });
    jsonOut(result);
    return 0;
  }
  if (sub === "review-start") {
    const result = await ctx.caller.insight.reviewStart({ wrongId });
    if (json) jsonOut(result);
    else ok(result.already ? "已在复习计划中" : "已加入复习计划");
    return 0;
  }
  if (sub === "review-done") {
    const remembered = flagBool(flags, "remembered");
    const result = await ctx.caller.insight.reviewDone({ wrongId, remembered });
    if (json) jsonOut(result);
    else ok(`${remembered ? "记住了" : "没记住"}，下一阶段 ${result.stage}，${result.days} 天后复习`);
    return 0;
  }
  throw new Error(`未知 insight 子命令：${sub}`);
}

async function vocabCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  if (sub === "list") {
    const fam = flagNum(flags, "familiarity");
    const rows = (await ctx.caller.vocab.list(fam === undefined ? undefined : { familiarity: fam })) as Record<
      string,
      unknown
    >[];
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`生词本（${rows.length}）`);
      table(
        ["ID", "单词", "释义", "熟悉度", "出处"],
        rows.map((r) => [r.id, r.word, truncate(String(r.zh ?? "—"), 40), r.familiarity, r.passageId ?? "—"]),
      );
    }
    return 0;
  }
  if (sub === "lookup") {
    await ctx.ensureLlm(flags);
    const word = rest[1] ?? "";
    if (!word) throw new Error("用法：vocab lookup <word> [--context ...] [--passage <id>]");
    const result = await ctx.caller.vocab.lookup({
      word,
      context: flagStr(flags, "context"),
      passageId: flagNum(flags, "passage"),
    });
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section(result.cached ? `已收录：${word}` : `已查词并收录：${word}`);
      kv("释义", result.item?.zh ?? "—");
      kv("熟词", result.cached ? "是" : "否");
    }
    return 0;
  }
  const id = Number(rest[1]);
  if (!Number.isFinite(id)) throw new Error(`用法：vocab ${sub} <id>`);
  if (sub === "set") {
    const familiarity = Number(rest[2] ?? flagNum(flags, "familiarity"));
    if (![0, 1, 2].includes(familiarity)) throw new Error("用法：vocab set <id> <0|1|2>");
    await ctx.caller.vocab.setFamiliarity({ id, familiarity });
    if (flagBool(flags, "json")) jsonOut({ ok: true, id, familiarity });
    else ok(`熟悉度已设为 ${familiarity}`);
    return 0;
  }
  if (sub === "image") {
    await ctx.ensureLlm(flags);
    const result = await ctx.caller.vocab.image({ id });
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      ok(`配图${result.cached ? "命中缓存" : "已生成"}（${String(result.image).length} bytes dataURL）`);
    }
    return 0;
  }
  if (sub === "remove") {
    await ctx.caller.vocab.remove({ id });
    if (flagBool(flags, "json")) jsonOut({ ok: true });
    else ok("已删除");
    return 0;
  }
  throw new Error(`未知 vocab 子命令：${sub}（可用 list / lookup / set / image / remove）`);
}

const ESSAY_TYPES = ["letter", "notice", "memo", "picture", "chart"] as const;
type EssayType = (typeof ESSAY_TYPES)[number];

async function essayCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  const json = flagBool(flags, "json");
  if (sub === "list") {
    const rows = (await ctx.caller.essay.list()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`作文（${rows.length}）`);
      table(
        ["ID", "标题", "类型", "分数", "已批改", "更新时间"],
        rows.map((r) => [r.id, truncate(String(r.title), 30), r.typeZh, r.score ?? "—", r.reviewed, fmtDate(r.updatedAt)]),
      );
    }
    return 0;
  }
  if (sub === "detail") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay detail <id>");
    jsonOut(await ctx.caller.essay.detail({ id }));
    return 0;
  }
  if (sub === "save") {
    const type = (flagStr(flags, "type") ?? "picture") as EssayType;
    if (!ESSAY_TYPES.includes(type)) throw new Error(`作文类型必须是 ${ESSAY_TYPES.join(" / ")}`);
    const prompt = flagStr(flags, "prompt") ?? "";
    if (!prompt) throw new Error("用法：essay save --prompt <题目> [--title ...] [--content ...] [--type picture]");
    const result = await ctx.caller.essay.save({
      id: flagNum(flags, "id"),
      title: flagStr(flags, "title") ?? "",
      essayType: type,
      prompt,
      content: flagStr(flags, "content") ?? "",
    });
    if (json) jsonOut(result);
    else ok(`已保存作文 #${result.id}`);
    return 0;
  }
  if (sub === "review") {
    await ctx.ensureLlm(flags);
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay review <essayId>");
    const result = await ctx.caller.essay.review({ essayId: id });
    jsonOut(result);
    return 0;
  }
  if (sub === "remove") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay remove <id>");
    jsonOut(await ctx.caller.essay.remove({ id }));
    return 0;
  }
  if (sub === "drafts") {
    const rows = (await ctx.caller.essay.draftList()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`作文草稿（${rows.length}）`);
      table(
        ["ID", "标题", "类型", "阶段", "更新时间"],
        rows.map((r) => [r.id, truncate(String(r.title), 30), r.essayType, r.step, fmtDate(r.updatedAt)]),
      );
    }
    return 0;
  }
  if (sub === "draft-status") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay draft-status <draftId>");
    const result = await ctx.caller.essay.draftStatus({ draftId: id });
    if (json) jsonOut(result);
    else {
      section(`草稿 #${result.id}`);
      kv("标题", result.title);
      kv("类型", result.essayType);
      kv("阶段", result.state.step ?? "—");
      kv("成稿 ID", result.essayId ?? "—");
      const outline = result.state.outline as { para: number; purpose?: string }[] | undefined;
      if (outline?.length) {
        line("");
        table(["段", "目的"], outline.map((o) => [o.para, o.purpose ?? "—"]));
      }
    }
    return 0;
  }
  if (sub === "draft-start") {
    await ctx.ensureLlm(flags);
    const type = (flagStr(flags, "type") ?? "picture") as EssayType;
    if (!ESSAY_TYPES.includes(type)) throw new Error(`作文类型必须是 ${ESSAY_TYPES.join(" / ")}`);
    const prompt = flagStr(flags, "prompt") ?? "";
    if (!prompt) throw new Error("用法：essay draft-start --prompt <Directions> [--type picture] [--mode guided|auto]");
    const mode = (flagStr(flags, "mode") ?? "guided") === "auto" ? "auto" : "guided";
    const result = await ctx.caller.essay.startDraft({
      essayType: type,
      prompt,
      useMaterials: flagBool(flags, "materials"),
      mode,
    });
    if (json) jsonOut(result);
    else {
      ok(`已创建草稿 #${result.id}（${mode}）`);
      jsonOut(result.state);
    }
    return 0;
  }
  if (sub === "draft-outline") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay draft-outline <draftId> [--outline '<json>']");
    const outline =
      (jsonFlag(flags, "outline") ??
        (flagStr(flags, "outline-file") ? readJsonFile(flagStr(flags, "outline-file")!) : undefined)) as
        | { para: number; purpose: string; points: string[]; keyExpressions: string[] }[]
        | undefined;
    const result = await ctx.caller.essay.confirmOutline({ draftId: id, outline });
    if (json) jsonOut(result);
    else ok(`草稿 #${id} 提纲已确认`);
    return 0;
  }
  if (sub === "draft-write") {
    await ctx.ensureLlm(flags);
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay draft-write <draftId> [--regen]");
    const result = await ctx.caller.essay.generateParagraph({ draftId: id, regenerate: flagBool(flags, "regen") });
    if (json) jsonOut(result);
    else {
      section(`草稿 #${id} · 当前段已生成`);
      jsonOut(result);
    }
    return 0;
  }
  if (sub === "draft-write-all") {
    await ctx.ensureLlm(flags);
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay draft-write-all <draftId>");
    const result = await ctx.caller.essay.generateAll({ draftId: id });
    if (json) jsonOut(result);
    else {
      ok(`草稿 #${id} 全文已生成`);
      jsonOut(result);
    }
    return 0;
  }
  if (sub === "draft-revise-outline") {
    await ctx.ensureLlm(flags);
    const id = Number(rest[1]);
    const note = flagStr(flags, "note") ?? "";
    if (!Number.isFinite(id) || !note) throw new Error("用法：essay draft-revise-outline <draftId> --note <意见>");
    const result = await ctx.caller.essay.reviseOutline({ draftId: id, note });
    if (json) jsonOut(result);
    else {
      ok(`草稿 #${id} 提纲已按意见修改`);
      jsonOut(result);
    }
    return 0;
  }
  if (sub === "draft-revise-para") {
    await ctx.ensureLlm(flags);
    const id = Number(rest[1]);
    const paraNo = Number(rest[2]);
    const note = flagStr(flags, "note") ?? "";
    if (!Number.isFinite(id) || !Number.isFinite(paraNo) || !note) {
      throw new Error("用法：essay draft-revise-para <draftId> <paraNo> --note <意见>");
    }
    const result = await ctx.caller.essay.reviseParagraph({ draftId: id, paraNo, note });
    if (json) jsonOut(result);
    else ok(`草稿 #${id} 第 ${paraNo} 段已修改`);
    return 0;
  }
  if (sub === "draft-confirm-para") {
    const id = Number(rest[1]);
    const paraNo = Number(rest[2]);
    const content = flagStr(flags, "content") ?? "";
    if (!Number.isFinite(id) || !Number.isFinite(paraNo) || !content) {
      throw new Error("用法：essay draft-confirm-para <draftId> <paraNo> --content <正文>");
    }
    const result = await ctx.caller.essay.confirmParagraph({ draftId: id, paraNo, content });
    if (json) jsonOut(result);
    else ok(`草稿 #${id} 第 ${paraNo} 段已确认`);
    return 0;
  }
  if (sub === "draft-finish") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay draft-finish <draftId> [--title ...]");
    const result = await ctx.caller.essay.finishDraft({ draftId: id, title: flagStr(flags, "title") });
    if (json) jsonOut(result);
    else ok(`草稿 #${id} 已收稿为作文 #${result.essayId ?? "?"}`);
    return 0;
  }
  if (sub === "draft-remove") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay draft-remove <draftId>");
    const result = await ctx.caller.essay.removeDraft({ draftId: id });
    if (json) jsonOut(result);
    else ok("草稿已删除");
    return 0;
  }
  if (sub === "materials") {
    const rows = (await ctx.caller.essay.materialList()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`个人素材（${rows.length}）`);
      table(
        ["ID", "类型", "标题", "创建时间"],
        rows.map((r) => [r.id, r.kind, truncate(String(r.title), 30), fmtDate(r.createdAt)]),
      );
    }
    return 0;
  }
  if (sub === "material-save") {
    const title = flagStr(flags, "title") ?? "";
    const content = flagStr(flags, "content") ?? "";
    if (!title || !content) {
      throw new Error("用法：essay material-save --title <标题> --content <正文> [--kind note] [--id 1]");
    }
    const kind = (flagStr(flags, "kind") ?? "note") as "template" | "sentence" | "note" | "model" | "vocab";
    const result = await ctx.caller.essay.materialSave({ id: flagNum(flags, "id"), kind, title, content });
    if (json) jsonOut(result);
    else ok(`素材已保存 #${result.id}`);
    return 0;
  }
  if (sub === "material-remove") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：essay material-remove <id>");
    const result = await ctx.caller.essay.materialRemove({ id });
    if (json) jsonOut(result);
    else ok("素材已删除");
    return 0;
  }
  throw new Error(
    `未知 essay 子命令：${sub}（可用 list/detail/save/review/remove/drafts/draft-*/materials/material-*）`,
  );
}

async function adminCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "overview";
  const json = flagBool(flags, "json");
  const needId = (label: string): number => {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error(`用法：admin ${label} <id>`);
    return id;
  };

  if (sub === "overview") {
    const data = (await ctx.caller.admin.overview()) as Record<string, unknown>;
    if (json) jsonOut(data);
    else {
      section("全站总览");
      for (const [k, v] of Object.entries(data.totals as Record<string, number>)) kv(k, v);
      kv("失败任务", data.failedJobs);
    }
    return 0;
  }
  if (sub === "users") {
    const rows = (await ctx.caller.admin.listUsers()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`用户（${rows.length}）`);
      table(
        ["ID", "昵称", "角色", "记录", "错题", "生词", "创建时间"],
        rows.map((r) => {
          const s = (r.stats ?? {}) as Record<string, unknown>;
          return [r.id, r.name, r.role, s.records ?? 0, s.wrong ?? 0, s.vocab ?? 0, fmtDate(r.createdAt)];
        }),
      );
    }
    return 0;
  }
  if (sub === "user") {
    const id = needId("user");
    const name = flagStr(flags, "name");
    const avatarChar = flagStr(flags, "avatar");
    const role = flagStr(flags, "role") as "user" | "admin" | undefined;
    if (!name && !avatarChar && !role) {
      const rows = (await ctx.caller.admin.listUsers()) as Record<string, unknown>[];
      const row = rows.find((r) => Number(r.id) === id);
      if (!row) throw new Error(`用户不存在：#${id}`);
      if (json) jsonOut(row);
      else {
        section(`用户 #${id}`);
        kv("昵称", row.name);
        kv("角色", row.role);
        for (const [k, v] of Object.entries((row.stats ?? {}) as Record<string, unknown>)) kv(k, v);
        kv("创建时间", fmtDate(row.createdAt));
      }
      return 0;
    }
    const result = await ctx.caller.admin.updateUser({ id, name, avatarChar, role });
    if (json) jsonOut(result);
    else ok(`用户已更新：${result.user.name}（${result.user.role}）`);
    return 0;
  }
  if (sub === "reset-password") {
    const id = needId("reset-password");
    const password = flagStr(flags, "password") ?? "";
    if (password.length < 6) throw new Error("用法：admin reset-password <id> --password <至少6位> --yes");
    if (!flagBool(flags, "yes")) throw new Error(`危险操作：确认请加 --yes（admin reset-password ${id} --yes）`);
    jsonOut(await ctx.caller.admin.resetUserPassword({ id, newPassword: password }));
    return 0;
  }
  if (sub === "reset-recovery") {
    const id = needId("reset-recovery");
    const question = flagStr(flags, "question") ?? "";
    const answer = flagStr(flags, "answer") ?? "";
    if (!question || !answer) {
      throw new Error("用法：admin reset-recovery <id> --question <问题> --answer <答案> --yes");
    }
    if (!flagBool(flags, "yes")) throw new Error(`危险操作：确认请加 --yes（admin reset-recovery ${id} --yes）`);
    jsonOut(await ctx.caller.admin.resetUserRecovery({ id, question, answer }));
    return 0;
  }
  if (sub === "user-data") {
    const data = await ctx.caller.admin.viewUserData({ id: needId("user-data") });
    jsonOut(data);
    return 0;
  }
  if (sub === "clear-user" || sub === "delete-user") {
    const id = needId(sub);
    if (!flagBool(flags, "yes")) throw new Error(`危险操作：确认请加 --yes（admin ${sub} ${id} --yes）`);
    const result =
      sub === "clear-user"
        ? await ctx.caller.admin.clearUserData({ id })
        : await ctx.caller.admin.deleteUser({ id });
    if (json) jsonOut(result);
    else ok(sub === "clear-user" ? `已清空用户 #${id} 的数据` : `已删除用户 #${id}`);
    return 0;
  }
  if (sub === "settings") {
    jsonOut(await ctx.caller.admin.getSettings());
    return 0;
  }
  if (sub === "set") {
    const k = rest[1];
    const v = rest[2] ?? flagStr(flags, "value");
    if (!k || v === undefined) throw new Error("用法：admin set <key> <value>");
    const result = await ctx.caller.admin.setSetting({ k, v });
    if (json) jsonOut(result);
    else ok(`设置已写入：${k}`);
    return 0;
  }
  if (sub === "clause") {
    const clauseId = rest[1];
    const title = flagStr(flags, "title") ?? "";
    const content = flagStr(flags, "content") ?? "";
    if (!clauseId || !title || !content) {
      throw new Error("用法：admin clause <clauseId> --title <标题> --content <正文>");
    }
    const result = await ctx.caller.admin.updateClause({ clauseId, title, content });
    if (json) jsonOut(result);
    else ok(`条款已更新：${clauseId}`);
    return 0;
  }
  if (sub === "tickets") {
    const status = (flagStr(flags, "status") ?? "all") as "all" | "open" | "processing" | "resolved" | "closed";
    const rows = (await ctx.caller.ticket.adminList({ status })) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`工单（${status}，${rows.length}）`);
      table(
        ["ID", "用户", "类型", "状态", "标题", "更新时间"],
        rows.map((r) => [r.id, r.userId, r.kind, r.status, truncate(String(r.title), 30), fmtDate(r.updatedAt)]),
      );
    }
    return 0;
  }
  if (sub === "ticket-reply") {
    const ticketId = needId("ticket-reply");
    const content = flagStr(flags, "content") ?? "";
    if (!content) throw new Error("用法：admin ticket-reply <ticketId> --content <回复> [--status processing]");
    const status = flagStr(flags, "status") as "open" | "processing" | "resolved" | "closed" | undefined;
    const result = await ctx.caller.ticket.adminReply({ ticketId, content, status });
    if (json) jsonOut(result);
    else ok(`工单 #${ticketId} 已回复`);
    return 0;
  }
  if (sub === "notice") {
    const title = flagStr(flags, "title") ?? "";
    const content = flagStr(flags, "content") ?? "";
    if (!title || !content) throw new Error("用法：admin notice --title <标题> --content <正文> [--digest ...]");
    const result = await ctx.caller.ticket.publishNotice({
      title,
      content,
      digest: flagStr(flags, "digest"),
    });
    if (json) jsonOut(result);
    else ok(`公告已发布 #${result.id}`);
    return 0;
  }
  if (sub === "notice-remove") {
    const id = needId("notice-remove");
    const result = await ctx.caller.ticket.removeNotice({ id });
    if (json) jsonOut(result);
    else ok(`公告已下架 #${id}`);
    return 0;
  }
  throw new Error(`未知 admin 子命令：${sub}（overview/users/user/reset-*/user-data/clear-user/delete-user/settings/set/clause/tickets/ticket-reply/notice/notice-remove）`);
}

/* ------------------------------------------------------------------ */
/* 工单 / 公告                                                          */
/* ------------------------------------------------------------------ */

async function ticketCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  const json = flagBool(flags, "json");

  if (sub === "list") {
    const rows = (await ctx.caller.ticket.myList()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`我的工单（${rows.length}）`);
      table(
        ["ID", "类型", "标题", "状态", "最新回复", "更新时间"],
        rows.map((r) => {
          const last = r.lastReply as { content?: string } | null;
          return [r.id, r.kind, truncate(String(r.title), 24), r.status, truncate(last?.content ?? "—", 24), fmtDate(r.updatedAt)];
        }),
      );
    }
    return 0;
  }

  if (sub === "show" || sub === "detail") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：ticket show <id>");
    const data = (await ctx.caller.ticket.detail({ id })) as {
      ticket: Record<string, unknown>;
      replies: Record<string, unknown>[];
      attachments: { id: number; name: string; size: number }[];
      authorName: string;
    };
    if (json) jsonOut(data);
    else {
      section(`工单 #${id} · ${data.ticket.title}`);
      kv("状态", data.ticket.status);
      kv("类型", data.ticket.kind);
      kv("提交人", data.authorName || "—");
      kv("页面", data.ticket.pageUrl || "—");
      line("");
      line(String(data.ticket.content ?? ""));
      if (data.attachments.length) {
        line("");
        kv("附件", data.attachments.map((a) => `${a.name}（${a.size}B）`).join("、"));
      }
      if (data.replies.length) {
        line("");
        section("对话");
        for (const r of data.replies) {
          line(`  ${color.dim(`[${r.authorRole}]`)} ${r.content}`);
        }
      }
    }
    return 0;
  }

  if (sub === "create") {
    const kind = (flagStr(flags, "kind") ?? "bug") as "bug" | "suggest" | "question" | "other";
    if (!["bug", "suggest", "question", "other"].includes(kind)) {
      throw new Error("--kind 只能是 bug / suggest / question / other");
    }
    const title = flagStr(flags, "title") ?? "";
    const content = flagStr(flags, "content") ?? "";
    if (title.length < 2 || content.length < 2) {
      throw new Error('用法：ticket create --title "标题" --content "描述" [--kind bug]');
    }
    const result = await ctx.caller.ticket.create({
      kind,
      title,
      content,
      pageUrl: flagStr(flags, "page-url") ?? "",
      locationText: flagStr(flags, "location") ?? "",
      errorText: flagStr(flags, "error-text") ?? "",
      userAgent: flagStr(flags, "user-agent") ?? "",
      viewport: flagStr(flags, "viewport") ?? "",
      appVersion: flagStr(flags, "app-version") ?? "",
    });
    if (json) jsonOut(result);
    else ok(`工单已提交 #${result.id}`);
    return 0;
  }

  if (sub === "reply") {
    const id = Number(rest[1]);
    const content = flagStr(flags, "content") ?? "";
    if (!Number.isFinite(id) || !content) throw new Error("用法：ticket reply <id> --content <补充说明>");
    const result = await ctx.caller.ticket.reply({ ticketId: id, content });
    if (json) jsonOut(result);
    else ok(`工单 #${id} 已追问`);
    return 0;
  }

  if (sub === "close") {
    const id = Number(rest[1]);
    if (!Number.isFinite(id)) throw new Error("用法：ticket close <id>");
    const result = await ctx.caller.ticket.close({ ticketId: id });
    if (json) jsonOut(result);
    else ok(`工单 #${id} 已关闭`);
    return 0;
  }

  if (sub === "notices") {
    const rows = (await ctx.caller.ticket.notices()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`公告（${rows.length}）`);
      table(
        ["ID", "标题", "摘要", "时间"],
        rows.map((r) => [r.id, truncate(String(r.title), 24), truncate(String(r.digest ?? r.content ?? ""), 40), fmtDate(r.createdAt)]),
      );
    }
    return 0;
  }

  throw new Error(`未知 ticket 子命令：${sub}（可用 list / show / create / reply / close / notices）`);
}

async function prefCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "get";
  const key = rest[1] ?? flagStr(flags, "key");
  if (!key) throw new Error("用法：pref get <key> | pref set <key> <value>");
  if (sub === "get") {
    const result = (await ctx.caller.agent.getPref({ key })) as { value: string | null };
    if (flagBool(flags, "json")) jsonOut(result);
    else line(result.value ?? "");
    return 0;
  }
  if (sub === "set") {
    const value = rest[2] ?? flagStr(flags, "value") ?? "";
    const result = await ctx.caller.agent.setPref({ key, value });
    if (flagBool(flags, "json")) jsonOut(result);
    else ok(`偏好已写入：${key} = ${value}`);
    return 0;
  }
  throw new Error(`未知 pref 子命令：${sub}（可用 get / set）`);
}

async function statsCommand(ctx: CliContext, flags: Flags): Promise<number> {
  const stats = (await ctx.caller.agent.stats()) as Record<string, unknown>;
  if (flagBool(flags, "json")) {
    jsonOut(stats);
    return 0;
  }
  section("学习统计");
  kv("已练篇章", `${stats.donePassages}/${stats.totalPassages}`);
  kv("总正确率", `${stats.accuracy}%`);
  kv("累计题目", stats.totalQuestions);
  kv("连续天数", stats.streak);
  kv("待攻克错题", `${stats.wrongOpen}/${stats.wrongTotal}`);
  const byType = stats.byType as { qType: string; total: number; accuracy: number }[];
  if (byType.length) {
    line("");
    section("八题型");
    table(
      ["题型", "题量", "正确率"],
      byType.map((t) => [Q_TYPE_ZH.get(t.qType) ?? t.qType, t.total, `${t.accuracy}%`]),
    );
  }
  const byYear = stats.byYear as { year: number; done: number; accuracy: number }[];
  if (byYear.length) {
    line("");
    section("年份进度");
    table(
      ["年份", "已练", "正确率"],
      byYear.map((y) => [y.year, `${y.done}/4`, y.done ? `${y.accuracy}%` : "—"]),
    );
  }
  return 0;
}

/* ------------------------------------------------------------------ */
/* 导出 / LLM / 通用调用                                               */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* 渠道 / 提示词 / 复盘定制卷                                            */
/* ------------------------------------------------------------------ */

async function channelCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  const json = flagBool(flags, "json");
  const id = Number(rest[1]);
  const needId = (): number => {
    if (!Number.isFinite(id)) throw new Error(`用法：channel ${sub} <channelId>`);
    return id;
  };

  if (sub === "list") {
    const rows = (await ctx.caller.channel.list()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`渠道（${rows.length}）`);
      table(
        ["ID", "名称", "类型", "协议", "模型", "默认", "启用", "Key"],
        rows.map((r) => [
          r.id,
          truncate(String(r.name), 20),
          r.kind,
          r.protocol,
          truncate(((r.models ?? []) as string[]).join(","), 28),
          r.isDefault ? "是" : "—",
          r.enabled ? "是" : "否",
          r.apiKey ?? "—",
        ]),
      );
    }
    return 0;
  }

  if (sub === "test") {
    const result = await ctx.caller.channel.test({ id: needId(), model: flagStr(flags, "model") });
    if (json) jsonOut(result);
    else {
      section(`渠道 #${id} · 连通性`);
      jsonOut(result);
    }
    return 0;
  }

  if (sub === "test-image") {
    // 实际出图会消耗绘图额度：与 App 一致，必须显式确认。
    if (!flagBool(flags, "confirm")) throw new Error("实际出图会消耗绘图额度；确认请加 --confirm");
    const result = await ctx.caller.channel.testImage({ confirm: true });
    if (json) jsonOut(result);
    else {
      section("实际出图试跑");
      jsonOut(result);
    }
    return 0;
  }

  if (sub === "models") {
    const result = await ctx.caller.channel.fetchModels({ id: needId() });
    jsonOut(result);
    return 0;
  }

  if (sub === "add-model") {
    const model = rest[2] ?? flagStr(flags, "model");
    if (!model) throw new Error("用法：channel add-model <channelId> <model>");
    const result = await ctx.caller.channel.addModel({ id: needId(), model });
    if (json) jsonOut(result);
    else ok(`已追加模型，当前：${result.models.join(", ")}`);
    return 0;
  }

  if (sub === "create") {
    const name = flagStr(flags, "name") ?? "";
    const kind = (flagStr(flags, "kind") ?? "chat") as "chat" | "image";
    const protocol = (flagStr(flags, "protocol") ?? "openai") as "openai" | "anthropic";
    const baseUrl = flagStr(flags, "base") ?? "";
    const apiKey = flagStr(flags, "key") ?? "";
    if (!name || !baseUrl || !apiKey) {
      throw new Error(
        "用法：channel create --name <名称> --base <url> --key <key> [--kind chat|image] [--protocol openai|anthropic] [--models a,b] [--default]",
      );
    }
    const models = (flagStr(flags, "models") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const result = await ctx.caller.channel.create({
      name,
      kind,
      protocol,
      baseUrl,
      apiKey,
      models,
      isDefault: flagBool(flags, "default"),
    });
    if (json) jsonOut(result);
    else ok(`渠道已创建 #${result?.id ?? "?"}`);
    return 0;
  }

  if (sub === "update") {
    const patch: Record<string, unknown> = { id: needId() };
    const name = flagStr(flags, "name");
    const protocol = flagStr(flags, "protocol");
    const base = flagStr(flags, "base");
    const key = flagStr(flags, "key");
    const models = flagStr(flags, "models");
    if (name) patch.name = name;
    if (protocol) patch.protocol = protocol;
    if (base) patch.baseUrl = base;
    if (key) patch.apiKey = key;
    if (models) patch.models = models.split(",").map((s) => s.trim()).filter(Boolean);
    if (flagBool(flags, "enable")) patch.enabled = true;
    if (flagBool(flags, "disable")) patch.enabled = false;
    if (flagBool(flags, "default")) patch.isDefault = true;
    if (Object.keys(patch).length === 1) {
      throw new Error("用法：channel update <id> [--name ...] [--base ...] [--key ...] [--models a,b] [--enable|--disable] [--default]");
    }
    const result = await ctx.caller.channel.update(
      patch as unknown as Parameters<typeof ctx.caller.channel.update>[0],
    );
    if (json) jsonOut(result);
    else ok(`渠道 #${id} 已更新`);
    return 0;
  }

  if (sub === "remove" || sub === "delete") {
    const channelId = needId();
    if (!flagBool(flags, "yes")) throw new Error(`危险操作：确认请加 --yes（channel remove ${channelId} --yes）`);
    const result = await ctx.caller.channel.remove({ id: channelId });
    if (json) jsonOut(result);
    else ok(`渠道 #${channelId} 已删除（连带绑定）`);
    return 0;
  }

  if (sub === "bindings") {
    const rows = (await ctx.caller.channel.listBindings()) as Record<string, unknown>[];
    const channels = (await ctx.caller.channel.list()) as Record<string, unknown>[];
    const nameOf = new Map(channels.map((c) => [Number(c.id), String(c.name)]));
    if (json) jsonOut(rows);
    else {
      section(`角色绑定（${rows.length}）`);
      table(
        ["角色", "范围", "渠道", "模型", "思考强度"],
        rows.map((r) => [
          r.role,
          r.userId === null || r.userId === undefined ? "全站" : `个人#${r.userId}`,
          `${nameOf.get(Number(r.channelId)) ?? "?"} (#${r.channelId})`,
          r.model,
          r.reasoningEffort ?? "—",
        ]),
      );
    }
    return 0;
  }

  if (sub === "bind") {
    const role = flagStr(flags, "role");
    const channelId = flagNum(flags, "channel");
    const model = flagStr(flags, "model");
    if (!role || channelId === undefined || !model) {
      throw new Error(
        "用法：channel bind --role <角色> --channel <渠道ID> --model <模型> [--effort low|medium|high] [--personal]",
      );
    }
    const roleIds = new Set<string>(BINDING_ROLES.map((r) => r.id));
    if (!roleIds.has(role)) {
      throw new Error(`未知角色：${role}（可用 ${[...roleIds].join(" / ")}）`);
    }
    const effort = flagStr(flags, "effort");
    const efforts = ["none", "low", "medium", "high", "xhigh", "max"];
    if (effort !== undefined && !efforts.includes(effort)) {
      throw new Error(`--effort 只能是 ${efforts.join(" / ")}；收到：${effort}`);
    }
    const result = await ctx.caller.channel.setBinding({
      role,
      channelId,
      model,
      reasoningEffort: effort as "none" | "low" | "medium" | "high" | "xhigh" | "max" | undefined,
      personal: flagBool(flags, "personal"),
    });
    if (json) jsonOut(result);
    else ok(`已绑定 ${role} → 渠道 #${channelId} · ${model}${flagBool(flags, "personal") ? "（个人）" : "（全站）"}`);
    return 0;
  }

  if (sub === "unbind") {
    const role = flagStr(flags, "role");
    if (!role) throw new Error("用法：channel unbind --role <角色> [--personal]");
    const result = await ctx.caller.channel.removeBinding({ role, personal: flagBool(flags, "personal") });
    if (json) jsonOut(result);
    else ok(`已解除绑定：${role}${flagBool(flags, "personal") ? "（个人）" : "（全站）"}`);
    return 0;
  }

  if (sub === "set-bindings") {
    const file = flagStr(flags, "file");
    if (!file) throw new Error("用法：channel set-bindings --file <plan.json> [--personal]");
    let data: unknown;
    try {
      data = readJsonFile(file);
    } catch (error) {
      throw new Error(`--file 不是合法 JSON：${errText(error)}`);
    }
    const wrapped = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
    const rawItems = Array.isArray(data) ? data : wrapped?.items;
    if (!Array.isArray(rawItems)) {
      throw new Error("--file 应为数组，或包含 items 字段的对象（[{role, binding:{channelId,model}|null}]）");
    }
    const roleIds = new Set<string>(BINDING_ROLES.map((r) => r.id));
    const items = rawItems.map((raw, i) => {
      const item = raw as { role?: unknown; binding?: unknown };
      const role = String(item.role ?? "");
      if (!roleIds.has(role)) throw new Error(`第 ${i + 1} 项角色未知：${role}`);
      if (item.binding === null || item.binding === undefined) return { role, binding: null };
      const b = item.binding as { channelId?: unknown; model?: unknown; reasoningEffort?: unknown };
      const channelId = Number(b.channelId);
      const model = String(b.model ?? "");
      if (!Number.isFinite(channelId) || !model) {
        throw new Error(`第 ${i + 1} 项绑定缺少 channelId 或 model`);
      }
      const effort = b.reasoningEffort === null || b.reasoningEffort === undefined ? undefined : String(b.reasoningEffort);
      return { role, binding: { channelId, model, reasoningEffort: effort } };
    });
    const result = await ctx.caller.channel.setBindings(
      { items, personal: flagBool(flags, "personal") } as unknown as Parameters<
        typeof ctx.caller.channel.setBindings
      >[0],
    );
    if (json) jsonOut(result);
    else ok(`已批量保存 ${result.count} 条绑定${flagBool(flags, "personal") ? "（个人）" : "（全站）"}`);
    return 0;
  }

  if (sub === "resolve") {
    const role = flagStr(flags, "role");
    if (!role) throw new Error("用法：channel resolve --role <角色> [--kind chat|image]");
    const kindRaw = flagStr(flags, "kind") ?? "chat";
    if (kindRaw !== "chat" && kindRaw !== "image") {
      throw new Error(`--kind 只能是 chat 或 image；收到：${kindRaw}`);
    }
    const result = (await ctx.caller.channel.resolve({ role, kind: kindRaw })) as Record<string, unknown> | null;
    if (json) jsonOut(result);
    else if (!result) warn(`角色 ${role} 当前无可用绑定（返回 null）`);
    else {
      section(`角色路由 · ${role}`);
      kv("渠道", `${result.name ?? "?"} (#${result.id ?? "?"})`);
      kv("模型", result.model ?? "—");
      kv("思考强度", result.reasoningEffort ?? "—");
      kv("Key", result.apiKey ?? "—");
    }
    return 0;
  }

  if (sub === "self-check") {
    const result = await ctx.caller.channel.selfCheck();
    if (json) jsonOut(result);
    else {
      section(`渠道自检（${result.channels.length} 个渠道）`);
      table(
        ["渠道", "类型", "范围", "结果", "说明"],
        result.channels.map((r) => [r.name, r.kind, r.scope, r.ok ? "正常" : "异常", truncate(String(r.detail), 50)]),
      );
      section(`角色试跑（${result.roles.length} 个角色）`);
      table(
        ["角色", "来源", "结果", "说明"],
        result.roles.map((r) => [r.role, r.source || "—", r.ok ? "正常" : "异常", truncate(String(r.detail), 50)]),
      );
    }
    return result.roles.every((r) => r.ok) ? 0 : 1;
  }

  throw new Error(
    `未知 channel 子命令：${sub}（可用 list/test/models/add-model/create/update/remove/bindings/bind/unbind/set-bindings/resolve/self-check）`,
  );
}

async function promptCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  const json = flagBool(flags, "json");
  const rows = (await ctx.caller.prompt.list()) as Record<string, unknown>[];

  if (sub === "list") {
    const role = flagStr(flags, "role");
    const filtered = role ? rows.filter((r) => r.agentRole === role) : rows;
    if (json) jsonOut(filtered);
    else {
      section(`提示词资产（${filtered.length}）`);
      table(
        ["角色", "名称", "版本", "范围", "生效", "更新时间"],
        filtered.map((r) => [
          r.agentRole,
          truncate(String(r.name), 24),
          r.version,
          r.userId ? `用户 #${r.userId}` : "全站",
          r.isActive ? "是" : "否",
          fmtDate(r.updatedAt),
        ]),
      );
    }
    return 0;
  }

  if (sub === "show") {
    const role = rest[1] ?? flagStr(flags, "role");
    if (!role) throw new Error("用法：prompt show <agentRole>");
    const mine = rows.find((r) => r.agentRole === role && r.userId === ctx.userId && r.isActive);
    const active = mine ?? rows.find((r) => r.agentRole === role && !r.userId && r.isActive);
    if (!active) throw new Error(`没有生效中的提示词：${role}`);
    if (json) jsonOut(active);
    else {
      section(`提示词 · ${role}`);
      kv("名称", active.name);
      kv("版本", active.version);
      kv("范围", active.userId ? `用户 #${active.userId}` : "全站");
      line("");
      line(String(active.content));
    }
    return 0;
  }

  if (sub === "save") {
    const role = rest[1] ?? flagStr(flags, "role") ?? "";
    const name = flagStr(flags, "name") ?? role;
    const content =
      flagStr(flags, "content") ??
      (flagStr(flags, "file") ? fs.readFileSync(path.resolve(flagStr(flags, "file")!), "utf8") : "");
    if (!role || !content.trim()) {
      throw new Error("用法：prompt save <agentRole> [--name 名称] (--content 正文 | --file prompt.txt) [--personal]");
    }
    const result = await ctx.caller.prompt.save({
      agentRole: role,
      name,
      content,
      personal: flagBool(flags, "personal"),
    });
    if (json) jsonOut(result);
    else ok(`提示词已保存：${role}${flagBool(flags, "personal") ? "（个人）" : "（全站）"}`);
    return 0;
  }

  throw new Error(`未知 prompt 子命令：${sub}（可用 list / show / save）`);
}

async function retroCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "for";
  const json = flagBool(flags, "json");

  if (sub === "for") {
    const recordId = Number(rest[1]);
    if (!Number.isFinite(recordId)) throw new Error("用法：retro for <recordId>");
    const rows = (await ctx.caller.retro.forRecord({ recordId })) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section(`记录 #${recordId} 的定制卷（${rows.length}）`);
      table(
        ["ID", "生成题集", "自评", "模型", "时间"],
        rows.map((r) => [r.id, r.generatedId, truncate(String(r.selfNote ?? "—"), 30), r.modelUsed, fmtDate(r.createdAt)]),
      );
    }
    return 0;
  }

  if (sub === "create") {
    await ctx.ensureLlm(flags);
    const recordId = flagNum(flags, "record");
    const refId = flagNum(flags, "passage");
    if (recordId === undefined && refId === undefined) {
      throw new Error("用法：retro create (--record <recordId> | --passage <passageId>) [--kind exam|generated] [--note 自评]");
    }
    const kind = (flagStr(flags, "kind") ?? "exam") as "exam" | "generated";
    const result = await ctx.caller.retro.create({
      kind,
      refId: refId ?? 0,
      recordId,
      selfNote: flagStr(flags, "note") ?? "",
    });
    if (json) jsonOut(result);
    else {
      ok(`定制卷已生成 #${result.id}（生成题集 #${result.generatedId}${result.reused ? "，复用缓存" : ""}）`);
      const qs = (result.set.questions ?? []) as { qNo: number; stem: string }[];
      table(
        ["题", "题干"],
        qs.map((q) => [q.qNo, truncate(q.stem, 50)]),
      );
    }
    return 0;
  }

  throw new Error(`未知 retro 子命令：${sub}（可用 for / create）`);
}

/* ------------------------------------------------------------------ */
/* 账号（登录 / 注册 / 找回 / 资料）                                     */
/* ------------------------------------------------------------------ */

async function authCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "me";
  const json = flagBool(flags, "json");

  if (sub === "me") {
    const result = await ctx.caller.auth.me();
    if (json) jsonOut(result);
    else if (!result) line("未登录");
    else {
      section("当前身份");
      kv("ID", result.id);
      kv("昵称", result.name);
      kv("角色", result.role);
      kv("头像", result.avatarChar ?? "—");
    }
    return 0;
  }

  if (sub === "site-info") {
    const result = await ctx.caller.auth.siteInfo();
    if (json) jsonOut(result);
    else {
      section("站点信息");
      kv("开放注册", result.registrationOpen ? "是" : "否");
      kv("公告", result.announcement || "—");
    }
    return 0;
  }

  if (sub === "register") {
    const name = flagStr(flags, "name") ?? "";
    const password = flagStr(flags, "password") ?? "";
    const question = flagStr(flags, "question") ?? "";
    const answer = flagStr(flags, "answer") ?? "";
    if (!name || password.length < 6 || !question || !answer) {
      throw new Error(
        '用法：auth register --name <昵称> --password <至少6位> --question "密保问题" --answer "密保答案" [--avatar X]',
      );
    }
    const result = await ctx.caller.auth.register({
      name,
      password,
      recoveryQuestion: question,
      recoveryAnswer: answer,
      avatarChar: flagStr(flags, "avatar"),
    });
    if (json) jsonOut(result);
    else ok(`注册成功：${result.user.name}（#${result.user.id}）`);
    return 0;
  }

  if (sub === "login") {
    const name = flagStr(flags, "name") ?? "";
    const password = flagStr(flags, "password") ?? "";
    if (!name || !password) throw new Error("用法：auth login --name <昵称> --password <密码>");
    const result = await ctx.caller.auth.login({ name, password });
    if (json) jsonOut(result);
    else {
      ok(`登录成功：${result.user.name}（#${result.user.id}）`);
      kv("会话 token", `${result.token.slice(0, 8)}…（CLI 身份仍由 --user 决定）`);
    }
    return 0;
  }

  if (sub === "logout") {
    const result = await ctx.caller.auth.logout();
    // 清本地登录态：配置文件中可能残留的 session/token/auth 字段（CLI 业务身份仍由 --user 决定）
    const file = configPath(flags);
    let cleared = false;
    if (fs.existsSync(file)) {
      try {
        const data = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
        if ("session" in data || "token" in data || "auth" in data) {
          delete data.session;
          delete data.token;
          delete data.auth;
          fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
          cleared = true;
        }
      } catch {
        // 配置损坏时不阻断退出登录
      }
    }
    if (json) jsonOut({ ...result, cleared });
    else ok(`已退出登录${cleared ? "，本地会话字段已清除" : ""}（CLI 身份仍由 --user 决定）`);
    return 0;
  }

  if (sub === "recovery-question") {
    const name = flagStr(flags, "name") ?? "";
    if (!name) throw new Error("用法：auth recovery-question --name <昵称>");
    const result = await ctx.caller.auth.recoveryQuestionFor({ name });
    if (json) jsonOut(result);
    else kv("密保问题", result.question);
    return 0;
  }

  if (sub === "reset-password") {
    const name = flagStr(flags, "name") ?? "";
    const answer = flagStr(flags, "answer") ?? "";
    const newPassword = flagStr(flags, "new-password") ?? "";
    if (!name || !answer || newPassword.length < 6) {
      throw new Error('用法：auth reset-password --name <昵称> --answer "密保答案" --new-password <至少6位>');
    }
    const result = await ctx.caller.auth.resetPassword({ name, recoveryAnswer: answer, newPassword });
    if (json) jsonOut(result);
    else ok(`密码已重置：${result.user.name}`);
    return 0;
  }

  if (sub === "change-password") {
    const oldPassword = flagStr(flags, "old-password") ?? "";
    const newPassword = flagStr(flags, "new-password") ?? "";
    if (!oldPassword || newPassword.length < 6) {
      throw new Error("用法：auth change-password --old-password <旧> --new-password <至少6位>");
    }
    const result = await ctx.caller.auth.changePassword({ oldPassword, newPassword });
    if (json) jsonOut(result);
    else ok("密码已修改");
    return 0;
  }

  if (sub === "change-recovery") {
    const password = flagStr(flags, "password") ?? "";
    const question = flagStr(flags, "question") ?? "";
    const answer = flagStr(flags, "answer") ?? "";
    if (!password || !question || !answer) {
      throw new Error("用法：auth change-recovery --password <密码> --question <问题> --answer <答案>");
    }
    const result = await ctx.caller.auth.changeRecovery({ password, recoveryQuestion: question, recoveryAnswer: answer });
    if (json) jsonOut(result);
    else ok("密保已更新");
    return 0;
  }

  if (sub === "update-profile") {
    const name = flagStr(flags, "name");
    const avatarChar = flagStr(flags, "avatar");
    if (!name && !avatarChar) throw new Error("用法：auth update-profile [--name <新昵称>] [--avatar <字>]");
    const result = await ctx.caller.auth.updateProfile({ name, avatarChar });
    if (json) jsonOut(result);
    else ok(`资料已更新：${result.user.name}`);
    return 0;
  }

  if (sub === "export-data") {
    const data = await ctx.caller.auth.exportData();
    const out = path.resolve(
      flagStr(flags, "out") ??
        `kaoyan-user-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12)}.json`,
    );
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
    const counts = {
      practiceRecords: data.practiceRecords.length,
      wrongItems: data.wrongItems.length,
      vocab: data.vocab.length,
      prompts: data.prompts.length,
      bindings: data.bindings.length,
    };
    if (json) jsonOut({ ok: true, out, user: data.user, counts });
    else {
      section("个人数据已导出");
      kv("文件", out);
      for (const [k, v] of Object.entries(counts)) kv(k, v);
    }
    return 0;
  }

  if (sub === "delete-account") {
    const password = flagStr(flags, "password") ?? "";
    if (!password) throw new Error("用法：auth delete-account --password <密码> --yes");
    if (!flagBool(flags, "yes")) throw new Error("危险操作：确认请加 --yes（会删除当前用户的全部数据）");
    const result = await ctx.caller.auth.deleteAccount({ password });
    if (json) jsonOut(result);
    else ok("账号已注销，个人数据已删除");
    return 0;
  }

  throw new Error(
    `未知 auth 子命令：${sub}（可用 me/site-info/register/login/recovery-question/reset-password/change-password/change-recovery/update-profile/export-data/delete-account）`,
  );
}

async function userCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "list";
  if (sub === "list") {
    const rows = (await ctx.caller.user.list()) as Record<string, unknown>[];
    if (flagBool(flags, "json")) jsonOut(rows);
    else {
      section(`用户列表（${rows.length}）`);
      table(
        ["ID", "昵称", "头像", "注册时间"],
        rows.map((r) => [r.id, r.name, r.avatarChar ?? "—", fmtDate(r.createdAt)]),
      );
    }
    return 0;
  }
  throw new Error(`未知 user 子命令：${sub}（可用 list）`);
}

async function exportCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "backup";
  if (sub === "backup") {
    const data = (await ctx.caller.export.fullBackup()) as Record<string, unknown>;
    const out = path.resolve(
      flagStr(flags, "out") ??
        `kaoyan-backup-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12)}.json`,
    );
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
    if (flagBool(flags, "json")) {
      jsonOut({ ok: true, out, counts: backupCounts(data) });
    } else {
      section("备份完成");
      kv("文件", out);
      for (const [k, v] of Object.entries(backupCounts(data))) kv(k, v);
    }
    return 0;
  }
  if (sub === "import") {
    const file = rest[1];
    if (!file) throw new Error("用法：export import <backup.json> [--strategy skip|overwrite] [--apply]");
    const backup = JSON.parse(fs.readFileSync(path.resolve(file), "utf8")) as Record<string, unknown>;
    const strategy = (flagStr(flags, "strategy") ?? "skip") as "skip" | "overwrite";
    const dryRun = !flagBool(flags, "apply");
    const result = await ctx.caller.export.importBackup({ backup, strategy, dryRun });
    if (flagBool(flags, "json")) jsonOut(result);
    else {
      section(dryRun ? "导入预演（未写入）" : "导入完成");
      jsonOut(result);
      if (dryRun) warn("加 --apply 才会真正写入");
    }
    return 0;
  }
  throw new Error(`未知 export 子命令：${sub}（可用 backup / import）`);
}

function backupCounts(data: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of ["practiceRecords", "wrongItems", "wrongInsights", "vocabItems", "generatedSets", "essays", "essayDrafts", "userMaterials"]) {
    const v = data[key];
    out[key] = Array.isArray(v) ? v.length : 0;
  }
  return out;
}

function trimBase(url: string): string {
  return url.replace(/\/+$/, "").replace(/\/v1$/, "");
}

async function runLlmTest(cfg: LlmConfig): Promise<Record<string, unknown>> {
  const started = Date.now();
  try {
    const url =
      cfg.protocol === "anthropic"
        ? `${trimBase(cfg.baseUrl)}/v1/messages`
        : `${trimBase(cfg.baseUrl)}/v1/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.protocol === "anthropic") {
      headers["x-api-key"] = cfg.apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }
    const body =
      cfg.protocol === "anthropic"
        ? {
            model: cfg.model,
            max_tokens: 32,
            messages: [{ role: "user", content: "Reply with exactly: OK" }],
          }
        : {
            model: cfg.model,
            messages: [{ role: "user", content: "Reply with exactly: OK" }],
            max_tokens: 32,
          };
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // 非 JSON 响应，保留原文
    }
    if (!res.ok) {
      const err = parsed.error as { message?: string } | string | undefined;
      const message = typeof err === "string" ? err : err?.message;
      return {
        ok: false,
        status: res.status,
        latencyMs: Date.now() - started,
        error: message ?? text.slice(0, 200),
      };
    }
    const choices = parsed.choices as { message?: { content?: string } }[] | undefined;
    const content = parsed.content as { text?: string }[] | undefined;
    const reply = choices?.[0]?.message?.content ?? content?.[0]?.text ?? text.slice(0, 80);
    return {
      ok: true,
      status: res.status,
      latencyMs: Date.now() - started,
      model: (parsed.model as string | undefined) ?? cfg.model,
      reply: String(reply).trim(),
    };
  } catch (error) {
    return { ok: false, latencyMs: Date.now() - started, error: errText(error) };
  }
}

async function listModels(cfg: LlmConfig): Promise<string[]> {
  const url = `${trimBase(cfg.baseUrl)}/v1/models`;
  const headers: Record<string, string> =
    cfg.protocol === "anthropic" ? { "x-api-key": cfg.apiKey } : { Authorization: `Bearer ${cfg.apiKey}` };
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  const data = (await res.json().catch(() => ({}))) as { data?: { id?: string }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(`获取模型失败 (${res.status}): ${data.error?.message ?? "unknown"}`);
  return (data.data ?? []).map((m) => m.id ?? "").filter(Boolean);
}

async function llmCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const sub = rest[0] ?? "test";
  const json = flagBool(flags, "json");

  if (sub === "setup") {
    const baseUrl = flagStr(flags, "base") ?? flagStr(flags, "llm-base");
    const apiKey = flagStr(flags, "key") ?? flagStr(flags, "llm-key");
    const model = flagStr(flags, "model") ?? flagStr(flags, "llm-model");
    if (!baseUrl || !apiKey || !model) {
      throw new Error(
        "用法：llm setup --base <url> --key <key> --model <model> [--image-model ...] [--protocol openai|anthropic]",
      );
    }
    const cfg: LlmConfig = {
      baseUrl,
      apiKey,
      model,
      imageModel: flagStr(flags, "image-model") ?? flagStr(flags, "llm-image-model"),
      protocol: (flagStr(flags, "protocol") ?? "openai") === "anthropic" ? "anthropic" : "openai",
      reasoningEffort: flagStr(flags, "effort"),
    };
    const file = writeLlmConfig(cfg, flags);
    if (json) jsonOut({ ok: true, config: file, llm: { ...cfg, apiKey: maskKey(cfg.apiKey) } });
    else {
      section("LLM 配置已保存");
      kv("文件", file);
      kv("Base URL", cfg.baseUrl);
      kv("模型", cfg.model);
      kv("Key", maskKey(cfg.apiKey));
      warn("配置文件含明文 Key，已设为 0600；不要提交到仓库");
    }
    return 0;
  }

  const cfg = readLlmConfig(flags);
  if (!cfg) throw new Error("未配置 LLM；先运行 llm setup 或传入 --llm-base/--llm-key/--llm-model");

  if (sub === "test") {
    const result = await runLlmTest(cfg);
    if (json) jsonOut(result);
    else if (result.ok) {
      section("LLM 连通");
      kv("Base URL", cfg.baseUrl);
      kv("模型", result.model);
      kv("耗时", `${result.latencyMs}ms`);
      kv("回复", result.reply);
      ok("连通正常");
    } else {
      fail(`连通失败：${String(result.error)}`);
    }
    return result.ok ? 0 : 1;
  }

  if (sub === "models") {
    const models = await listModels(cfg);
    if (json) jsonOut(models);
    else {
      section(`可用模型（${models.length}）`);
      for (const m of models) line(`  ${m}`);
    }
    return 0;
  }

  if (sub === "route") {
    await applyLlm(ctx, cfg);
    const rows = (await ctx.caller.channel.routeMap()) as Record<string, unknown>[];
    if (json) jsonOut(rows);
    else {
      section("渠道路由");
      table(
        ["角色", "来源", "渠道", "模型", "思考强度"],
        rows.map((r) => [r.role, r.source ?? "—", r.channelName ?? "—", r.model ?? "—", r.reasoningEffort ?? "—"]),
      );
    }
    return 0;
  }

  if (sub === "config") {
    jsonOut({ ...cfg, apiKey: maskKey(cfg.apiKey) });
    return 0;
  }

  throw new Error(`未知 llm 子命令：${sub}（可用 setup / test / models / route / config）`);
}

async function callCommand(ctx: CliContext, rest: string[], flags: Flags): Promise<number> {
  const endpoint = rest[0];
  if (!endpoint) throw new Error("用法：call <router.proc> [--input '<json>'] [--input-file <path>]");
  const inputFile = flagStr(flags, "input-file");
  const raw = inputFile ? fs.readFileSync(path.resolve(inputFile), "utf8") : flagStr(flags, "input");
  let input: Record<string, unknown> | undefined;
  if (raw) {
    try {
      input = JSON.parse(raw) as Record<string, unknown>;
    } catch (error) {
      throw new Error(`入参不是合法 JSON：${errText(error)}`);
    }
  }
  const fn = procedure(ctx.caller, endpoint);
  const result = await fn(input);
  jsonOut(result);
  return 0;
}

/* ------------------------------------------------------------------ */
/* 入口                                                                */
/* ------------------------------------------------------------------ */

async function dispatch(ctx: CliContext, positionals: string[], flags: Flags): Promise<number> {
  const cmd = positionals[0];
  switch (cmd) {
    case "doctor":
      return doctor(ctx, flags);
    case "db":
      return dbCommand(ctx, positionals.slice(1), flags);
    case "passage":
      return passageCommand(ctx, positionals.slice(1), flags);
    case "knowledge":
      return knowledgeCommand(ctx, positionals.slice(1), flags);
    case "method":
      return methodCommand(ctx, positionals.slice(1), flags);
    case "agent":
      return agentCommand(ctx, positionals.slice(1), flags);
    case "practice":
      return practiceCommand(ctx, positionals.slice(1), flags);
    case "pipeline":
      return pipelineCommand(ctx, positionals.slice(1), flags);
    case "interactive":
      return interactiveCommand(ctx, positionals.slice(1), flags);
    case "wrong":
      return wrongCommand(ctx, positionals.slice(1), flags);
    case "insight":
      return insightCommand(ctx, positionals.slice(1), flags);
    case "vocab":
      return vocabCommand(ctx, positionals.slice(1), flags);
    case "essay":
      return essayCommand(ctx, positionals.slice(1), flags);
    case "admin":
      return adminCommand(ctx, positionals.slice(1), flags);
    case "generate":
      return generateCommand(ctx, positionals.slice(1), flags);
    case "ticket":
      return ticketCommand(ctx, positionals.slice(1), flags);
    case "pref":
      return prefCommand(ctx, positionals.slice(1), flags);
    case "channel":
      return channelCommand(ctx, positionals.slice(1), flags);
    case "prompt":
      return promptCommand(ctx, positionals.slice(1), flags);
    case "retro":
      return retroCommand(ctx, positionals.slice(1), flags);
    case "auth":
      return authCommand(ctx, positionals.slice(1), flags);
    case "user":
      return userCommand(ctx, positionals.slice(1), flags);
    case "stats":
      return statsCommand(ctx, flags);
    case "export":
      return exportCommand(ctx, positionals.slice(1), flags);
    case "llm":
      return llmCommand(ctx, positionals.slice(1), flags);
    case "call":
      return callCommand(ctx, positionals.slice(1), flags);
    default:
      if (flagBool(flags, "json")) jsonOut({ ok: false, error: `未知命令：${cmd}` });
      else {
        fail(`未知命令：${cmd}`);
        printHelp();
      }
      return 2;
  }
}

async function main(argv: string[]): Promise<number> {
  const { positionals, flags } = parseArgv(argv);
  setColor(!flagBool(flags, "no-color") && !process.env.NO_COLOR);
  setQuiet(flagBool(flags, "quiet"));

  const cmd = positionals[0];
  if (flagBool(flags, "version") || cmd === "version") {
    setQuiet(false);
    line(`kaoyan ${version(path.resolve(process.env.KAOYAN_ROOT ?? process.cwd()))}`);
    return 0;
  }
  if (flagBool(flags, "help")) {
    setQuiet(false);
    if (cmd && cmd !== "help" && GROUP_HELP[cmd]) line(GROUP_HELP[cmd]);
    else printHelp();
    return 0;
  }
  if (!cmd || cmd === "help") {
    setQuiet(false);
    printHelp();
    return 0;
  }
  if (cmd === "db" && positionals[1] === "path") {
    const p = paths(flags);
    if (flagBool(flags, "json")) jsonOut(p);
    else {
      kv("种子库", p.seed);
      kv("工作库", p.work);
      kv("状态目录", p.state);
      kv("配置文件", p.config);
    }
    return 0;
  }
  if (cmd === "db" && positionals[1] === "reset") {
    if (flagBool(flags, "ephemeral") || flagBool(flags, "readonly")) {
      throw new Error("--ephemeral/--readonly 下不能重置工作库");
    }
    const p = resetWorkDb(flags);
    if (flagBool(flags, "json")) jsonOut({ ok: true, ...p });
    else ok(`工作库已重置：${p.work}`);
    return 0;
  }

  const ctx = await openCli(flags);
  try {
    return await dispatch(ctx, positionals, flags);
  } finally {
    try {
      ctx.save();
    } catch (error) {
      warn(`回写工作库失败：${errText(error)}`);
    }
    ctx.close();
  }
}

// 管道到 head/less 时上游提前关闭会产生 EPIPE；这是正常用法，不应打印堆栈
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    fail(errText(error));
    process.exitCode = 1;
  });
