import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Binding, Channel } from "@db/schema";

const state = vi.hoisted(() => ({ channels: [] as Channel[], bindings: [] as Binding[] }));
const sql = vi.hoisted(() => {
  function params(node: unknown): unknown[] {
    if (!node || typeof node !== "object") return [];
    if (Array.isArray(node)) return node.flatMap(params);
    const value = node as { constructor?: { name?: string }; value?: unknown; queryChunks?: unknown };
    if (value.constructor?.name === "Param") return [value.value];
    return value.queryChunks ? params(value.queryChunks) : [];
  }
  return { params };
});

vi.mock("./queries/connection", () => ({
  getDb: () => ({
    query: {
      channels: {
        findFirst: ({ where }: { where: unknown }) => {
          const id = Number(sql.params(where)[0]);
          return Promise.resolve(state.channels.find((c) => c.id === id));
        },
      },
      bindings: {
        findFirst: ({ where }: { where: unknown }) => {
          const values = sql.params(where);
          const role = String(values[0]);
          const personal = values.length > 1;
          const userId = personal ? Number(values[1]) : null;
          return Promise.resolve(state.bindings.find((b) => b.role === role && (personal ? b.userId === userId : b.userId === null)));
        },
      },
    },
    select: () => ({
      from: () => ({
        where: (where: unknown) => {
          const kind = String(sql.params(where)[0]);
          return Promise.resolve(state.channels.filter((c) => c.kind === kind));
        },
      }),
    }),
  }),
}));

import { resolveBinding } from "./channelRouter";

function channel(patch: Partial<Channel> & Pick<Channel, "id" | "kind" | "userId">): Channel {
  return {
    name: `channel-${patch.id}`,
    protocol: "openai",
    baseUrl: "https://example.invalid",
    apiKey: "test-placeholder",
    models: [`model-${patch.id}`],
    reasoningEffort: null,
    config: { retries: 0 },
    enabled: true,
    isDefault: false,
    createdAt: new Date(0),
    ...patch,
  };
}

function binding(patch: Partial<Binding> & Pick<Binding, "id" | "role" | "channelId" | "userId">): Binding {
  const target = state.channels.find((c) => c.id === patch.channelId);
  return {
    model: target?.models[0] ?? "missing-model",
    reasoningEffort: null,
    ...patch,
  };
}

beforeEach(() => {
  state.channels = [
    channel({ id: 1, kind: "chat", userId: 10, name: "same", models: ["exact"] }),
    channel({ id: 2, kind: "chat", userId: 10, name: "personal-default", models: ["personal-default-model"] }),
    channel({ id: 3, kind: "chat", userId: null, name: "global-exact", models: ["global-exact-model"] }),
    channel({ id: 4, kind: "chat", userId: null, name: "global-default", models: ["global-default-model"] }),
    channel({ id: 5, kind: "chat", userId: 10, name: "disabled", models: ["disabled-model"], enabled: false }),
    channel({ id: 6, kind: "image", userId: 10, name: "personal-image", models: ["image-model"] }),
    channel({ id: 7, kind: "image", userId: null, name: "global-image", models: ["global-image-model"] }),
    channel({ id: 8, kind: "chat", userId: 11, name: "same", models: ["other-user-model"] }),
  ];
  state.bindings = [];
});

describe("resolveBinding 回落矩阵", () => {
  it("个人精确角色优先于个人默认与全站精确", async () => {
    state.bindings = [
      binding({ id: 1, role: "agent_assoc", channelId: 1, userId: 10, model: "exact" }),
      binding({ id: 2, role: "default_chat", channelId: 2, userId: 10 }),
      binding({ id: 3, role: "agent_assoc", channelId: 3, userId: null }),
    ];
    const r = await resolveBinding("agent_assoc", "chat", 10);
    expect(r?.channel.id).toBe(1);
    expect(r?.model).toBe("exact");
    expect(r?.source).toBe("personal");
  });

  it("只有个人 default_chat 时优先于全站精确与全站默认", async () => {
    state.bindings = [
      binding({ id: 1, role: "default_chat", channelId: 2, userId: 10 }),
      binding({ id: 2, role: "agent_assoc", channelId: 3, userId: null }),
      binding({ id: 3, role: "default_chat", channelId: 4, userId: null }),
    ];
    const r = await resolveBinding("agent_assoc", "chat", 10);
    expect(r?.channel.id).toBe(2);
    expect(r?.source).toBe("personal_default");
  });

  it("没有个人绑定时使用全站精确角色", async () => {
    state.bindings = [binding({ id: 1, role: "agent_assoc", channelId: 3, userId: null })];
    const r = await resolveBinding("agent_assoc", "chat", 10);
    expect(r?.channel.id).toBe(3);
    expect(r?.source).toBe("global");
  });

  it("个人精确渠道停用后回落到个人默认，不读取停用渠道", async () => {
    state.bindings = [
      binding({ id: 1, role: "agent_assoc", channelId: 5, userId: 10 }),
      binding({ id: 2, role: "default_chat", channelId: 2, userId: 10 }),
      binding({ id: 3, role: "agent_assoc", channelId: 3, userId: null }),
    ];
    const r = await resolveBinding("agent_assoc", "chat", 10);
    expect(r?.channel.id).toBe(2);
    expect(r?.source).toBe("personal_default");
  });

  it("个人渠道全部不可用时才回落全站默认", async () => {
    state.bindings = [
      binding({ id: 1, role: "agent_assoc", channelId: 5, userId: 10 }),
      binding({ id: 2, role: "default_chat", channelId: 4, userId: null }),
    ];
    const r = await resolveBinding("agent_assoc", "chat", 10);
    expect(r?.channel.id).toBe(4);
    expect(r?.source).toBe("default");
  });

  it("同名个人渠道严格按归属隔离", async () => {
    state.bindings = [
      binding({ id: 1, role: "agent_assoc", channelId: 1, userId: 10, model: "exact" }),
      binding({ id: 2, role: "agent_assoc", channelId: 8, userId: 11 }),
    ];
    expect((await resolveBinding("agent_assoc", "chat", 10))?.channel.id).toBe(1);
    expect((await resolveBinding("agent_assoc", "chat", 11))?.channel.id).toBe(8);
  });

  it("全站绑定不得借用任何个人渠道", async () => {
    state.bindings = [
      binding({ id: 1, role: "agent_assoc", channelId: 1, userId: null, model: "exact" }),
      binding({ id: 2, role: "default_chat", channelId: 4, userId: null }),
    ];
    const r = await resolveBinding("agent_assoc", "chat", 20);
    expect(r?.channel.id).toBe(4);
    expect(r?.source).toBe("default");
  });

  it("chat/image 不串用：错误用途的个人默认绑定被跳过", async () => {
    state.bindings = [
      binding({ id: 1, role: "default_chat", channelId: 6, userId: 10 }),
      binding({ id: 2, role: "default_image", channelId: 1, userId: 10 }),
      binding({ id: 3, role: "agent_assoc", channelId: 3, userId: null }),
      binding({ id: 4, role: "default_image", channelId: 7, userId: null }),
    ];
    expect((await resolveBinding("agent_assoc", "chat", 10))?.channel.id).toBe(3);
    const image = await resolveBinding("default_image", "image", 10);
    expect(image?.channel.id).toBe(7);
    expect(image?.source).toBe("global");
  });

  it("模型不在渠道清单中的绑定视为无效并继续回落", async () => {
    state.bindings = [
      binding({ id: 1, role: "agent_assoc", channelId: 1, userId: 10, model: "not-listed" }),
      binding({ id: 2, role: "default_chat", channelId: 2, userId: 10 }),
    ];
    const r = await resolveBinding("agent_assoc", "chat", 10);
    expect(r?.channel.id).toBe(2);
    expect(r?.source).toBe("personal_default");
  });

  it("无绑定时个人可用渠道优先于全站可用渠道", async () => {
    const r = await resolveBinding("agent_assoc", "chat", 10);
    expect(r?.channel.id).toBe(1);
    expect(r?.source).toBe("personal_any");
  });
});
