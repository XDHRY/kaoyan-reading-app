/** CLI 运行上下文：离线 SQLite + 进程内 tRPC caller + LLM 渠道注入。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import initSqlJs from "sql.js";
import type { Database } from "sql.js";
import { drizzle } from "drizzle-orm/sql-js";
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "../api/db/schema-sqlite";
import { channels, bindings, users } from "../api/db/schema-sqlite";
import "../src/offline/patch-sqljs";
import { setOfflineDb } from "../src/offline/connection";
import { repairOfflineJson } from "../src/offline/repair";
import { createOfflineCaller } from "../src/offline/caller";
import { BINDING_ROLES } from "../contracts/constants";
import { flagBool, flagStr, type ParsedArgs } from "./args";

function createDb(sqlDb: Database) {
  return drizzle(sqlDb, { schema });
}
export type CliDb = ReturnType<typeof createDb>;
export type Caller = ReturnType<typeof createOfflineCaller>;

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  imageModel?: string;
  protocol: "openai" | "anthropic";
  reasoningEffort?: string;
}

export interface CliContext {
  root: string;
  stateDir: string;
  seedPath: string;
  workPath: string;
  ephemeral: boolean;
  readonly: boolean;
  userId: number;
  sqlDb: Database;
  db: CliDb;
  caller: Caller;
  /** 把内存库原子写回工作库（ephemeral/readonly 时跳过） */
  save(): void;
  close(): void;
  count(table: string): number;
  all(sql: string, params?: unknown[]): Record<string, unknown>[];
  ensureLlm(flags: ParsedArgs["flags"]): Promise<LlmConfig>;
}

function projectRoot(): string {
  return path.resolve(process.env.KAOYAN_ROOT ?? process.cwd());
}

function stateDir(): string {
  return path.resolve(process.env.KAOYAN_CLI_HOME ?? path.join(os.homedir(), ".kaoyan-cli"));
}

export function configPath(flags: ParsedArgs["flags"]): string {
  const explicit = flagStr(flags, "config");
  return explicit ? path.resolve(explicit) : path.join(stateDir(), "config.json");
}

function readJsonFile(file: string): Record<string, unknown> | null {
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 读取 LLM 配置：命令行 > 环境变量 > 配置文件。缺任一关键字段返回 null。 */
export function readLlmConfig(flags: ParsedArgs["flags"]): LlmConfig | null {
  if (flagBool(flags, "no-llm")) return null;
  const file = readJsonFile(configPath(flags));
  const llm = (file?.llm && typeof file.llm === "object" ? file.llm : file) as Record<string, unknown> | null;

  const pick = (flag: string, env: string, key: string): string | undefined => {
    const fromFlag = flagStr(flags, flag);
    if (fromFlag !== undefined) return fromFlag;
    const fromEnv = process.env[env];
    if (fromEnv) return fromEnv;
    const fromFile = llm?.[key];
    return typeof fromFile === "string" && fromFile ? fromFile : undefined;
  };

  const baseUrl = pick("llm-base", "KAOYAN_LLM_BASE_URL", "baseUrl");
  const apiKey = pick("llm-key", "KAOYAN_LLM_API_KEY", "apiKey");
  const model = pick("llm-model", "KAOYAN_LLM_MODEL", "model");
  if (!baseUrl || !apiKey || !model) return null;

  const protocolRaw = pick("llm-protocol", "KAOYAN_LLM_PROTOCOL", "protocol") ?? "openai";
  return {
    baseUrl,
    apiKey,
    model,
    imageModel: pick("llm-image-model", "KAOYAN_LLM_IMAGE_MODEL", "imageModel"),
    protocol: protocolRaw === "anthropic" ? "anthropic" : "openai",
    reasoningEffort: pick("llm-effort", "KAOYAN_LLM_EFFORT", "reasoningEffort"),
  };
}

/** 写入 CLI 配置（合并已有内容；文件权限 0600）。 */
export function writeLlmConfig(cfg: LlmConfig, flags: ParsedArgs["flags"]): string {
  const file = configPath(flags);
  const existing = readJsonFile(file) ?? {};
  const next = { ...existing, llm: cfg };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Windows 不强制 POSIX 权限，忽略
  }
  return file;
}

export function maskKey(key: string): string {
  return key.length <= 8 ? "****" : `${key.slice(0, 3)}****${key.slice(-4)}`;
}

function upsertGlobalBinding(ctx: CliContext, role: string, channelId: number, model: string, effort?: string): Promise<void> {
  return (async () => {
    const existing = await ctx.db.query.bindings.findFirst({
      where: and(eq(bindings.role, role), isNull(bindings.userId)),
    });
    if (existing) {
      await ctx.db
        .update(bindings)
        .set({ channelId, model, reasoningEffort: effort ?? null })
        .where(eq(bindings.id, existing.id));
    } else {
      await ctx.db.insert(bindings).values({
        role,
        channelId,
        model,
        reasoningEffort: effort ?? null,
        userId: null,
      });
    }
  })();
}

async function upsertChannel(
  ctx: CliContext,
  name: string,
  kind: "chat" | "image",
  protocol: "openai" | "anthropic",
  baseUrl: string,
  apiKey: string,
  models: string[],
  effort?: string,
): Promise<number> {
  const existing = await ctx.db.query.channels.findFirst({ where: eq(channels.name, name) });
  if (existing) {
    await ctx.db
      .update(channels)
      .set({
        kind,
        protocol,
        baseUrl,
        apiKey,
        models,
        reasoningEffort: effort ?? null,
        enabled: true,
        isDefault: true,
        userId: null,
      })
      .where(eq(channels.id, existing.id));
    return existing.id;
  }
  // sqlite 版 schema 的类型面没有 $returningId（运行期由 patch-sqljs 补上），按最小接口断言
  const insert = ctx.db.insert(channels).values({
    name,
    kind,
    protocol,
    baseUrl,
    apiKey,
    models,
    reasoningEffort: effort ?? null,
    enabled: true,
    isDefault: true,
    userId: null,
  }) as unknown as { $returningId(): Promise<{ id: number }[]> };
  const inserted = await insert.$returningId();
  return Number(inserted[0]?.id ?? 0);
}

/** 把 CLI 的 LLM 配置注入离线库（覆盖全局绑定，不改 seed 文件）。 */
export async function applyLlm(ctx: CliContext, cfg: LlmConfig): Promise<number> {
  // 同类默认渠道只保留 CLI 这一个，避免「默认回落」命中空白 key 的旧渠道
  await ctx.db.update(channels).set({ isDefault: false }).where(eq(channels.kind, "chat"));
  const channelId = await upsertChannel(
    ctx,
    "CLI 调试渠道",
    "chat",
    cfg.protocol,
    cfg.baseUrl,
    cfg.apiKey,
    [cfg.model],
    cfg.reasoningEffort,
  );
  if (!channelId) throw new Error("创建 CLI 对话渠道失败");

  for (const role of BINDING_ROLES) {
    if (role.kind !== "chat") continue;
    await upsertGlobalBinding(ctx, role.id, channelId, cfg.model, cfg.reasoningEffort);
  }

  if (cfg.imageModel) {
    await ctx.db.update(channels).set({ isDefault: false }).where(eq(channels.kind, "image"));
    const imageChannelId = await upsertChannel(
      ctx,
      "CLI 调试绘图",
      "image",
      "openai",
      cfg.baseUrl,
      cfg.apiKey,
      [cfg.imageModel],
    );
    if (imageChannelId) {
      await upsertGlobalBinding(ctx, "default_image", imageChannelId, cfg.imageModel);
    }
  }
  return channelId;
}

export async function openCli(flags: ParsedArgs["flags"]): Promise<CliContext> {
  const root = projectRoot();
  const seedPath = path.resolve(flagStr(flags, "seed") ?? path.join(root, "public", "offline.db"));
  const dir = stateDir();
  const explicitDb = flagStr(flags, "db");
  const workPath = explicitDb ? path.resolve(explicitDb) : path.join(dir, "work.db");
  const ephemeral = flagBool(flags, "ephemeral");
  const readonly = flagBool(flags, "readonly");

  if (ephemeral && flagBool(flags, "reset")) {
    throw new Error("--ephemeral 与 --reset 不能同时使用（reset 需要写工作库）");
  }
  if (!fs.existsSync(seedPath)) {
    throw new Error(`找不到种子库：${seedPath}\n请先运行 npm run db:offline，或用 --seed 指定 offline.db`);
  }

  if (!ephemeral && !readonly) {
    fs.mkdirSync(path.dirname(workPath), { recursive: true });
    if (flagBool(flags, "reset") || !fs.existsSync(workPath)) {
      fs.copyFileSync(seedPath, workPath);
    }
  }

  const source = ephemeral ? seedPath : readonly && !fs.existsSync(workPath) ? seedPath : workPath;
  const SQL = await initSqlJs({
    locateFile: (file: string) => path.join(root, "node_modules", "sql.js", "dist", file),
  });
  const sqlDb = new SQL.Database(fs.readFileSync(source));
  repairOfflineJson(sqlDb);
  const db = createDb(sqlDb);
  setOfflineDb(db);

  const userFlag = flagStr(flags, "user");
  let userId = 1;
  if (userFlag) {
    if (/^\d+$/.test(userFlag)) userId = Number(userFlag);
    else {
      const row = await db.query.users.findFirst({ where: eq(users.name, userFlag) });
      if (!row) throw new Error(`用户不存在：${userFlag}`);
      userId = row.id;
    }
  }

  const caller = createOfflineCaller({ userId, silent: true });

  const ctx: CliContext = {
    root,
    stateDir: dir,
    seedPath,
    workPath,
    ephemeral,
    readonly,
    userId,
    sqlDb,
    db,
    caller,
    save() {
      if (ephemeral || readonly) return;
      const tmp = `${workPath}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, Buffer.from(sqlDb.export()));
      try {
        fs.renameSync(tmp, workPath);
      } catch {
        fs.copyFileSync(tmp, workPath);
        fs.unlinkSync(tmp);
      }
    },
    close() {
      sqlDb.close();
    },
    count(table: string) {
      if (!/^[a-z_][a-z0-9_]*$/i.test(table)) throw new Error(`非法表名：${table}`);
      const rows = sqlDb.exec(`SELECT COUNT(*) AS c FROM "${table}"`);
      return Number(rows[0]?.values[0]?.[0] ?? 0);
    },
    all(sql: string, params: unknown[] = []) {
      const stmt = sqlDb.prepare(sql);
      if (params.length) stmt.bind(params as never[]);
      const rows: Record<string, unknown>[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as Record<string, unknown>);
      stmt.free();
      return rows;
    },
    async ensureLlm(f) {
      const cfg = readLlmConfig(f);
      if (!cfg) {
        throw new Error(
          "未配置 LLM 渠道。先运行：\n" +
            "  npm run cli -- llm setup --base <https://.../v1> --key <key> --model <model>\n" +
            "或用环境变量 KAOYAN_LLM_BASE_URL / KAOYAN_LLM_API_KEY / KAOYAN_LLM_MODEL。",
        );
      }
      await applyLlm(ctx, cfg);
      return cfg;
    },
  };
  return ctx;
}

/** 不打开数据库即可执行的路径查询（db path）。 */
export function paths(flags: ParsedArgs["flags"]): { seed: string; work: string; state: string; config: string } {
  const root = projectRoot();
  const dir = stateDir();
  const explicitDb = flagStr(flags, "db");
  return {
    seed: path.resolve(flagStr(flags, "seed") ?? path.join(root, "public", "offline.db")),
    work: explicitDb ? path.resolve(explicitDb) : path.join(dir, "work.db"),
    state: dir,
    config: configPath(flags),
  };
}

/** db reset：不打开数据库，直接把种子库复制为工作库。 */
export function resetWorkDb(flags: ParsedArgs["flags"]): { seed: string; work: string } {
  const p = paths(flags);
  if (!fs.existsSync(p.seed)) {
    throw new Error(`找不到种子库：${p.seed}\n请先运行 npm run db:offline`);
  }
  fs.mkdirSync(path.dirname(p.work), { recursive: true });
  fs.copyFileSync(p.seed, p.work);
  return { seed: p.seed, work: p.work };
}
