import { z } from "zod";
import { and, eq, isNull, or } from "drizzle-orm";
import { createRouter, publicQuery } from "./middleware";
import type { TrpcContext } from "./context";
import { getDb } from "./queries/connection";
import { channels, bindings, type Channel, type ChannelConfig } from "@db/schema";
import { callChat, callImage, listModels, testChannel, filterModelsByKind } from "./llm/client";

/** key 脱敏：只回前端掩码 */
function mask(key: string): string {
  if (key.length <= 8) return "****";
  return `${key.slice(0, 3)}****${key.slice(-4)}`;
}

function toSafe<T extends { apiKey: string }>(c: T) {
  return { ...c, apiKey: mask(c.apiKey) };
}

const isAdmin = (ctx: TrpcContext) => ctx.user?.role === "admin";

/** 渠道管理权限：管理员可管一切；普通用户只能管自己的个人渠道 */
function canManageChannel(ctx: TrpcContext, ch: Channel): boolean {
  if (!ctx.user) return false;
  if (isAdmin(ctx)) return true;
  return ch.userId !== null && ch.userId === ctx.user.id;
}

const effortEnum = z.enum(["none", "low", "medium", "high", "xhigh", "max"]);

const configSchema = z.object({
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional(),
  timeoutSec: z.number().int().positive().max(600).optional(),
  retries: z.number().int().min(0).max(5).optional(),
  extraParams: z.record(z.string(), z.unknown()).optional(),
});

export const channelRouter = createRouter({
  /** 渠道列表（key 已脱敏）：全站节点 + 我的个人节点；管理员可见全部 */
  list: publicQuery.query(async ({ ctx }) => {
    const db = getDb();
    const rows = ctx.user
      ? isAdmin(ctx)
        ? await db.select().from(channels).orderBy(channels.id)
        : await db
            .select()
            .from(channels)
            .where(or(isNull(channels.userId), eq(channels.userId, ctx.user.id)))
            .orderBy(channels.id)
      : await db.select().from(channels).where(isNull(channels.userId)).orderBy(channels.id);
    return rows.map(toSafe);
  }),

  /** 新增渠道：personal=true 存为我的个人节点；全站节点仅管理员可建 */
  create: publicQuery
    .input(
      z.object({
        name: z.string().min(1).max(64),
        kind: z.enum(["chat", "image"]),
        protocol: z.enum(["openai", "anthropic"]),
        baseUrl: z.string().url(),
        apiKey: z.string().min(1),
        models: z.array(z.string()).default([]),
        reasoningEffort: effortEnum.nullable().optional(),
        config: configSchema.nullable().optional(),
        isDefault: z.boolean().default(false),
        personal: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const userId = input.personal ? (ctx.user?.id ?? null) : null;
      if (input.personal && !userId) throw new Error("请先登录再添加个人节点");
      if (!input.personal && !isAdmin(ctx)) throw new Error("全站节点仅管理员可管理");
      if (input.isDefault && !userId) {
        await db.update(channels).set({ isDefault: false }).where(eq(channels.kind, input.kind));
      }
      const [{ id }] = await db.insert(channels).values({
        ...input,
        isDefault: userId ? false : input.isDefault,
        reasoningEffort: input.reasoningEffort ?? null,
        config: input.config ?? null,
        userId,
      }).$returningId();
      const row = await db.query.channels.findFirst({ where: eq(channels.id, id) });
      return row ? toSafe(row) : null;
    }),

  /** 更新渠道（apiKey 传掩码原样则保留旧 key）；个人渠道仅本人/管理员，全站渠道仅管理员 */
  update: publicQuery
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).max(64).optional(),
        protocol: z.enum(["openai", "anthropic"]).optional(),
        baseUrl: z.string().url().optional(),
        apiKey: z.string().optional(),
        models: z.array(z.string()).optional(),
        reasoningEffort: effortEnum.nullable().optional(),
        config: configSchema.nullable().optional(),
        enabled: z.boolean().optional(),
        isDefault: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const { id, apiKey, isDefault, ...rest } = input;
      const old = await db.query.channels.findFirst({ where: eq(channels.id, id) });
      if (!old) throw new Error("渠道不存在");
      if (!canManageChannel(ctx, old)) throw new Error("无权修改该渠道");
      if (isDefault && old.userId === null) {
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

  /** 删除渠道（连同其绑定） */
  remove: publicQuery.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    const db = getDb();
    const ch = await db.query.channels.findFirst({ where: eq(channels.id, input.id) });
    if (!ch) throw new Error("渠道不存在");
    if (!canManageChannel(ctx, ch)) throw new Error("无权删除该渠道");
    await db.delete(bindings).where(eq(bindings.channelId, input.id));
    await db.delete(channels).where(eq(channels.id, input.id));
    return { ok: true };
  }),

  /** 拉取模型列表（用完整 key，服务端执行） */
  fetchModels: publicQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const ch = await db.query.channels.findFirst({ where: eq(channels.id, input.id) });
      if (!ch) throw new Error("渠道不存在");
      if (!canManageChannel(ctx, ch)) throw new Error("无权操作该渠道");
      const all = await listModels(ch);
      const filtered = filterModelsByKind(all, ch.kind);
      const models = filtered.length > 0 ? filtered : all;
      await db.update(channels).set({ models }).where(eq(channels.id, ch.id));
      return { models };
    }),

  /** 手动追加模型名（Anthropic 等无列表接口的协议用） */
  addModel: publicQuery
    .input(z.object({ id: z.number(), model: z.string().min(1).max(128) }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const ch = await db.query.channels.findFirst({ where: eq(channels.id, input.id) });
      if (!ch) throw new Error("渠道不存在");
      if (!canManageChannel(ctx, ch)) throw new Error("无权操作该渠道");
      const models = Array.from(new Set([...ch.models, input.model.trim()])).sort();
      await db.update(channels).set({ models }).where(eq(channels.id, ch.id));
      return { models };
    }),

  /** 连通性测试 */
  test: publicQuery
    .input(z.object({ id: z.number(), model: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const ch = await db.query.channels.findFirst({ where: eq(channels.id, input.id) });
      if (!ch) throw new Error("渠道不存在");
      if (!canManageChannel(ctx, ch)) throw new Error("无权测试该渠道");
      return testChannel(ch, input.model);
    }),

  /** 一键自检：可见渠道连通性 + 各角色按「我的个人绑定」解析试跑，标注来源 */
  selfCheck: publicQuery.mutation(async ({ ctx }) => {
    const db = getDb();
    const userId = ctx.user?.id;
    const visible = ctx.user
      ? await db.select().from(channels).where(or(isNull(channels.userId), eq(channels.userId, ctx.user.id)))
      : await db.select().from(channels).where(isNull(channels.userId));
    const channelResults: { id: number; name: string; kind: string; scope: string; ok: boolean; detail: string }[] = [];
    for (const ch of visible) {
      const scope = ch.userId ? "个人" : "全站";
      if (!ch.enabled) {
        channelResults.push({ id: ch.id, name: ch.name, kind: ch.kind, scope, ok: false, detail: "已停用" });
        continue;
      }
      const r = await testChannel(ch);
      channelResults.push({ id: ch.id, name: ch.name, kind: ch.kind, scope, ok: r.ok, detail: r.detail });
    }
    const roles = [
      "default_chat", "default_image", "agent_structure", "agent_question", "agent_locator",
      "agent_solver", "agent_reviewer", "agent_crosscheck", "agent_generator", "sentence_parser",
    ];
    const sourceLabel = (s?: string) =>
      s === "personal" ? "个人绑定" : s === "global" ? "全站绑定" : s === "default" ? "默认回落" : s === "any" ? "任意可用" : "";
    const roleResults: { role: string; ok: boolean; source: string; detail: string }[] = [];
    for (const role of roles) {
      const kind = role === "default_image" ? "image" : "chat";
      const resolved = await resolveBinding(role, kind, userId);
      if (!resolved) {
        roleResults.push({ role, ok: false, source: "", detail: "无可用绑定" });
        continue;
      }
      const src = sourceLabel(resolved.source);
      if (kind === "image") {
        roleResults.push({ role, ok: true, source: src, detail: `${resolved.channel.name} · ${resolved.model}（绘图不试跑）` });
        continue;
      }
      try {
        const r = await callChat(resolved.channel, resolved.model, [{ role: "user", content: "ping" }], {
          maxTokens: 16,
          reasoningEffort: resolved.reasoningEffort,
        });
        roleResults.push({ role, ok: true, source: src, detail: `${resolved.channel.name} · ${r.model} 正常` });
      } catch (e) {
        roleResults.push({ role, ok: false, source: src, detail: e instanceof Error ? e.message.slice(0, 200) : String(e) });
      }
    }
    return { channels: channelResults, roles: roleResults };
  }),

  /** 绑定列表：全站绑定 + 我的个人绑定（管理员看全部） */
  listBindings: publicQuery.query(async ({ ctx }) => {
    const db = getDb();
    if (ctx.user && isAdmin(ctx)) return db.select().from(bindings);
    if (ctx.user) {
      return db.select().from(bindings).where(or(isNull(bindings.userId), eq(bindings.userId, ctx.user.id)));
    }
    return db.select().from(bindings).where(isNull(bindings.userId));
  }),

  /** 设置绑定（reasoningEffort 为角色覆盖值，null=跟随渠道；personal=true 存为当前用户的个人覆盖） */
  setBinding: publicQuery
    .input(
      z.object({
        role: z.string(),
        channelId: z.number(),
        model: z.string().min(1),
        reasoningEffort: effortEnum.nullable().optional(),
        personal: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const userId = input.personal ? (ctx.user?.id ?? null) : null;
      if (input.personal && !userId) throw new Error("请先登录再设置个人绑定");
      if (!input.personal && !isAdmin(ctx)) throw new Error("全站绑定仅管理员可管理");
      const target = await db.query.channels.findFirst({ where: eq(channels.id, input.channelId) });
      if (!target) throw new Error("渠道不存在");
      if (userId && target.userId !== null && target.userId !== userId) {
        throw new Error("不能绑定他人的个人节点");
      }
      const scope = userId
        ? and(eq(bindings.role, input.role), eq(bindings.userId, userId))
        : and(eq(bindings.role, input.role), isNull(bindings.userId));
      const existing = await db.query.bindings.findFirst({ where: scope });
      if (existing) {
        await db
          .update(bindings)
          .set({
            channelId: input.channelId,
            model: input.model,
            reasoningEffort: input.reasoningEffort ?? null,
          })
          .where(eq(bindings.id, existing.id));
      } else {
        await db.insert(bindings).values({
          role: input.role,
          channelId: input.channelId,
          model: input.model,
          reasoningEffort: input.reasoningEffort ?? null,
          userId,
        });
      }
      return { ok: true };
    }),

  /** 删除绑定（personal=true 删自己的个人覆盖；全站绑定仅管理员） */
  removeBinding: publicQuery
    .input(z.object({ role: z.string(), personal: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const userId = input.personal ? (ctx.user?.id ?? null) : null;
      if (input.personal && !userId) throw new Error("请先登录");
      if (!input.personal && !isAdmin(ctx)) throw new Error("全站绑定仅管理员可管理");
      const scope = userId
        ? and(eq(bindings.role, input.role), eq(bindings.userId, userId))
        : and(eq(bindings.role, input.role), isNull(bindings.userId));
      await db.delete(bindings).where(scope);
      return { ok: true };
    }),

  /** 供内部 Agent 使用：按角色取渠道+模型（含完整 key，不出服务端） */
  resolve: publicQuery
    .input(z.object({ role: z.string(), kind: z.enum(["chat", "image"]).default("chat") }))
    .query(async ({ ctx, input }) => {
      const resolved = await resolveBinding(input.role, input.kind, ctx.user?.id);
      return resolved
        ? { ...toSafe(resolved.channel), model: resolved.model, reasoningEffort: resolved.reasoningEffort }
        : null;
    }),
});

export interface ResolvedBinding {
  channel: Channel;
  model: string;
  /** 三级回落后的思考强度：角色覆盖 → 渠道默认 → undefined（不发送） */
  reasoningEffort?: string;
  /** 命中来源：个人绑定 / 全站角色绑定 / 类型默认回落 / 任意可用渠道 */
  source?: "personal" | "global" | "default" | "any";
}

/** 内部：角色 → 渠道 + 模型，回退顺序：个人绑定 → 全站角色绑定 → 类型默认 → 任意可用渠道 */
export async function resolveBinding(
  role: string,
  kind: "chat" | "image",
  userId?: number,
): Promise<ResolvedBinding | null> {
  const db = getDb();
  const load = async (b: typeof bindings.$inferSelect | undefined, source: ResolvedBinding["source"]) => {
    if (!b) return null;
    const ch = await db.query.channels.findFirst({ where: eq(channels.id, b.channelId) });
    if (!ch?.enabled) return null;
    // 个人绑定不得指向他人的个人渠道
    if (b.userId && ch.userId !== null && ch.userId !== b.userId) return null;
    return { channel: ch, model: b.model, reasoningEffort: b.reasoningEffort ?? ch.reasoningEffort ?? undefined, source };
  };
  if (userId) {
    const mine = await db.query.bindings.findFirst({
      where: and(eq(bindings.role, role), eq(bindings.userId, userId)),
    });
    const r = await load(mine, "personal");
    if (r) return r;
  }
  const b = await db.query.bindings.findFirst({
    where: and(eq(bindings.role, role), isNull(bindings.userId)),
  });
  const r0 = await load(b, "global");
  if (r0) return r0;
  const fallbackRole = kind === "chat" ? "default_chat" : "default_image";
  const fb = await db.query.bindings.findFirst({
    where: and(eq(bindings.role, fallbackRole), isNull(bindings.userId)),
  });
  const r1 = await load(fb, "default");
  if (r1) return r1;
  const anyCh = (await db.select().from(channels).where(eq(channels.kind, kind))).find(
    (c) => c.enabled && c.userId === null,
  );
  if (anyCh?.models.length) {
    return { channel: anyCh, model: anyCh.models[0], reasoningEffort: anyCh.reasoningEffort ?? undefined, source: "any" };
  }
  return null;
}

export { callChat, callImage };
export type { ChannelConfig };
