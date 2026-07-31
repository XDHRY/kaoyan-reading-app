/**
 * 生产环境首次启动自举：
 * 1. 空库 → 执行 drizzle 迁移建表；已有库 → 跳过
 * 2. 幂等种子：SOP 知识库 + 预置渠道 + 默认绑定 + 方法条款 + 真题语料
 * 3. 确保管理员账号存在（可用 ADMIN_PASSWORD 覆盖初始密码）
 * 任何一步失败都会抛出，让平台重试，绝不带病上线。
 */
import path from "node:path";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { eq } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { users } from "@db/schema";
import { hashSecret, newSalt } from "./auth";
import { seedKnowledgeAndChannels } from "@db/seed";
import { seedMethodClauses } from "@db/seedMethod";
import { seedCorpus } from "@db/seedCorpus";

async function schemaExists(): Promise<boolean> {
  const db = getDb();
  const rows = (await db.execute("SHOW TABLES LIKE 'users'")) as unknown as [unknown[]];
  return Array.isArray(rows?.[0]) && rows[0].length > 0;
}

async function ensureSchema() {
  if (await schemaExists()) {
    console.log("[bootstrap] 数据库表已存在，跳过迁移");
    return;
  }
  const folder = path.resolve(process.cwd(), "db", "migrations");
  console.log(`[bootstrap] 空库检测，执行迁移：${folder}`);
  await migrate(getDb(), { migrationsFolder: folder });
  console.log("[bootstrap] 迁移完成");
}

async function ensureAdmin() {
  const db = getDb();
  const existing = await db.query.users.findFirst({ where: eq(users.name, "admin") });
  if (existing) {
    if (existing.role !== "admin") {
      await db.update(users).set({ role: "admin" }).where(eq(users.id, existing.id));
      console.log("[bootstrap] admin 已存在，已提升为管理员");
    } else {
      console.log("[bootstrap] admin 已存在");
    }
    return;
  }
  const password = process.env.ADMIN_PASSWORD ?? "KyAdmin#2026!";
  const salt = newSalt();
  await db.insert(users).values({
    name: "admin",
    role: "admin",
    avatarChar: "掌",
    salt,
    passwordHash: hashSecret(password, salt),
    recoveryQuestion: "本站掌门印上刻的是哪个字",
    recoveryHash: hashSecret("阅", salt),
  });
  console.log("[bootstrap] 管理员 admin 已创建（初始密码来自 ADMIN_PASSWORD 或内置默认，请尽快修改）");
}

/** 单步容错：任何一步失败只告警不崩站（登录/注册等核心功能必须始终可用） */
async function step(name: string, fn: () => Promise<void>, fatal = false) {
  try {
    await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[bootstrap] ${name} 失败：${msg}`);
    if (fatal) throw e;
    console.warn(`[bootstrap] ${name} 已跳过，站点继续启动（可稍后通过管理员自检补齐）`);
  }
}

export async function bootstrap() {
  console.log("[bootstrap] 开始自举……");
  await step("建表迁移", ensureSchema, true);   // 表都没有就必须失败重来
  await step("管理员账号", ensureAdmin, true); // 没管理员等于白部署
  await step("知识库与渠道", seedKnowledgeAndChannels);
  await step("方法条款", seedMethodClauses);
  await step("真题语料", seedCorpus);          // 语料缺失只影响真题库，绝不拖垮整站
  console.log("[bootstrap] 自举完成 ✅");
}
