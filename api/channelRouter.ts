import { z } from "zod";
import { eq } from "drizzle-orm";
import { createRouter, publicQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { channels, bindings } from "@db/schema";
import { callChat, callImage, listModels, testChannel, filterModelsByKind } from "./llm/client";

/** key 脱敏：只回前端掩码 */
function mask(key: string): string {
  if (key.length <= 8) return "****";
  return `${key.slice(0, 3)}****${key.slice(-4)}`;
}

function toSafe<T extends { apiKey: string }>(c: T) {
  return { ...c, apiKey: mask(c.apiKey) };
}

export const channelRouter = createRouter({
  /** 渠道列表（key 已脱敏） */
  list: publicQuery.query(async () => {
    const db = getDb();
    const rows = await db.select().from(channels).orderBy(channels.id);
    return rows.map(toSafe);
  }),

  /** 新增渠道 */
  create: publicQuery
    .input(
      z.object({
        name: z.string().min(1).max(64),
        kind: z.enum(["chat", "image"]),
        protocol: z.enum(["openai", "anthropic"]),
        baseUrl: z.string().url(),
        apiKey: z.string().min(1),
        models: z.array(z.string()).default([]),
        isDefault: z.boolean().default(false),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      if (input.isDefault) {
        await db.update(channels).set({ isDefault: false }).where(eq(channels.kind, input.kind));
      }
      const [{ id }] = await db.insert(channels).values(input).$returningId();
      const row = await db.query.channels.findFirst({ where: eq(channels.id, id) });
      return row ? toSafe(row) : null;
    }),

  /** 更新渠道（apiKey 传掩码原样则保留旧 key） */
  update: publicQuery
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).max(64).optional(),
        protocol: z.enum(["openai", "anthropic"]).optional(),
        baseUrl: z.string().url().optional(),
        apiKey: z.string().optional(),
        models: z.array(z.string()).optional(),
        enabled: z.boolean().optional(),
        isDefault: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      const { id, apiKey, isDefault, ...rest } = input;
      const old = await db.query.channels.findFirst({ where: eq(channels.id, id) });
      if (!old) throw new Error("渠道不存在");
      if (isDefault) {
        await db.update(channels).set({ isDefault: false }).where(eq(channels.kind, old.kind));
      }
      const keyChanged = apiKey && !apiKey.includes("****");
      await db
        .update(channels)
        .set({ ...rest, ...(keyChanged ? { apiKey } : {}), ...(isDefault !== undefined ? { isDefault } : {}) })
        .where(eq(channels.id, id));
      const row = await db.query.channels.findFirst({ where: eq(channels.id, id) });
      return row ? toSafe(row) : null;
    }),

  /** 删除渠道 */
  remove: publicQuery.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db = getDb();
    await db.delete(bindings).where(eq(bindings.channelId, input.id));
    await db.delete(channels).where(eq(channels.id, input.id));
    return { ok: true };
  }),

  /** 拉取模型列表（用完整 key，服务端执行） */
  fetchModels: publicQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = getDb();
      const ch = await db.query.channels.findFirst({ where: eq(channels.id, input.id) });
      if (!ch) throw new Error("渠道不存在");
      const all = await listModels(ch);
      const filtered = filterModelsByKind(all, ch.kind);
      const models = filtered.length > 0 ? filtered : all;
      await db.update(channels).set({ models }).where(eq(channels.id, ch.id));
      return { models };
    }),

  /** 连通性测试 */
  test: publicQuery
    .input(z.object({ id: z.number(), model: z.string().optional() }))
    .mutation(async ({ input }) => {
      const db = getDb();
      const ch = await db.query.channels.findFirst({ where: eq(channels.id, input.id) });
      if (!ch) throw new Error("渠道不存在");
      return testChannel(ch, input.model);
    }),

  /** 绑定列表 */
  listBindings: publicQuery.query(async () => {
    const db = getDb();
    return db.select().from(bindings);
  }),

  /** 设置绑定 */
  setBinding: publicQuery
    .input(z.object({ role: z.string(), channelId: z.number(), model: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const db = getDb();
      await db
        .insert(bindings)
        .values(input)
        .onDuplicateKeyUpdate({ set: { channelId: input.channelId, model: input.model } });
      return { ok: true };
    }),

  /** 供内部 Agent 使用：按角色取渠道+模型（含完整 key，不出服务端） */
  resolve: publicQuery
    .input(z.object({ role: z.string(), kind: z.enum(["chat", "image"]).default("chat") }))
    .query(async ({ input }) => {
      const resolved = await resolveBinding(input.role, input.kind);
      return resolved ? { ...toSafe(resolved.channel), model: resolved.model } : null;
    }),
});

/** 内部：角色 → 渠道 + 模型，回退顺序：角色绑定 → 类型默认 → 任意可用渠道 */
export async function resolveBinding(
  role: string,
  kind: "chat" | "image",
): Promise<{ channel: typeof channels.$inferSelect; model: string } | null> {
  const db = getDb();
  const b = await db.query.bindings.findFirst({ where: eq(bindings.role, role) });
  if (b) {
    const ch = await db.query.channels.findFirst({ where: eq(channels.id, b.channelId) });
    if (ch?.enabled) return { channel: ch, model: b.model };
  }
  const fallbackRole = kind === "chat" ? "default_chat" : "default_image";
  const fb = await db.query.bindings.findFirst({ where: eq(bindings.role, fallbackRole) });
  if (fb) {
    const ch = await db.query.channels.findFirst({ where: eq(channels.id, fb.channelId) });
    if (ch?.enabled) return { channel: ch, model: fb.model };
  }
  const anyCh = (await db.select().from(channels).where(eq(channels.kind, kind))).find((c) => c.enabled);
  if (anyCh?.models.length) return { channel: anyCh, model: anyCh.models[0] };
  return null;
}

export { callChat, callImage };
