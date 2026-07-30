/**
 * 双协议 LLM 适配层
 * 统一内部调用格式：OpenAI /v1/chat/completions 与 Anthropic /v1/messages 双向互转
 * key 只在服务端使用，永不回传前端明文
 */
import type { Channel } from "@db/schema";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatResult {
  content: string;
  usage?: { promptTokens?: number; completionTokens?: number };
  model: string;
}

const TIMEOUT_MS = 180_000;

/** 部分中转站/网关对非浏览器 UA 做风控拦截，统一携带浏览器 UA */
const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function trimBase(url: string): string {
  return url.replace(/\/+$/, "").replace(/\/v1$/, "");
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** 统一对话调用 */
export async function callChat(
  channel: Channel,
  model: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number } = {},
): Promise<ChatResult> {
  if (channel.protocol === "anthropic") {
    return callAnthropic(channel, model, messages, opts);
  }
  return callOpenAi(channel, model, messages, opts);
}

async function callOpenAi(
  channel: Channel,
  model: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number },
): Promise<ChatResult> {
  const res = await fetchWithTimeout(`${trimBase(channel.baseUrl)}/v1/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${channel.apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": BROWSER_UA,
    },
    body: JSON.stringify({
      model,
      messages,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`OpenAI 协议调用失败 (${res.status}): ${data?.error?.message ?? JSON.stringify(data).slice(0, 300)}`);
  }
  const choice = data?.choices?.[0];
  return {
    content: choice?.message?.content ?? "",
    usage: {
      promptTokens: data?.usage?.prompt_tokens,
      completionTokens: data?.usage?.completion_tokens,
    },
    model: data?.model ?? model,
  };
}

async function callAnthropic(
  channel: Channel,
  model: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number },
): Promise<ChatResult> {
  // OpenAI messages → Anthropic 格式：system 抽出为顶层字段
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const anthropicMessages = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role, content: m.content }));

  const res = await fetchWithTimeout(`${trimBase(channel.baseUrl)}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": channel.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
      "User-Agent": BROWSER_UA,
    },
    body: JSON.stringify({
      model,
      max_tokens: opts.maxTokens ?? 4096,
      ...(system ? { system } : {}),
      messages: anthropicMessages,
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Anthropic 协议调用失败 (${res.status}): ${data?.error?.message ?? JSON.stringify(data).slice(0, 300)}`);
  }
  // Anthropic 返回 → 统一格式
  const content = Array.isArray(data?.content)
    ? data.content.filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("")
    : "";
  return {
    content,
    usage: {
      promptTokens: data?.usage?.input_tokens,
      completionTokens: data?.usage?.output_tokens,
    },
    model: data?.model ?? model,
  };
}

/** 绘图调用（OpenAI 图像格式；Anthropic 协议渠道不支持绘图，前置拦截） */
export async function callImage(
  channel: Channel,
  model: string,
  prompt: string,
  opts: { size?: string; quality?: string } = {},
): Promise<{ b64?: string; url?: string }> {
  if (channel.protocol === "anthropic") {
    throw new Error("Anthropic 协议渠道不支持绘图，请选择 OpenAI 协议的绘图渠道");
  }
  const res = await fetchWithTimeout(`${trimBase(channel.baseUrl)}/v1/images/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${channel.apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": BROWSER_UA,
    },
    body: JSON.stringify({
      model,
      prompt,
      size: opts.size ?? "1024x1024",
      ...(opts.quality ? { quality: opts.quality } : {}),
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`绘图调用失败 (${res.status}): ${data?.error?.message ?? JSON.stringify(data).slice(0, 300)}`);
  }
  const item = data?.data?.[0] ?? {};
  return { b64: item.b64_json, url: item.url };
}

/** 拉取渠道模型列表 */
export async function listModels(channel: Pick<Channel, "baseUrl" | "apiKey" | "protocol">): Promise<string[]> {
  const base = trimBase(channel.baseUrl);
  const headers: Record<string, string> =
    channel.protocol === "anthropic"
      ? { "x-api-key": channel.apiKey, "anthropic-version": "2023-06-01", "User-Agent": BROWSER_UA }
      : { Authorization: `Bearer ${channel.apiKey}`, "User-Agent": BROWSER_UA };
  const res = await fetchWithTimeout(`${base}/v1/models`, { headers });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`拉取模型列表失败 (${res.status}): ${data?.error?.message ?? res.statusText}`);
  }
  const ids = (data?.data ?? []).map((m: { id?: string }) => m.id).filter(Boolean) as string[];
  return ids.sort();
}

/** 渠道连通性测试：发一条最小请求 */
export async function testChannel(channel: Channel, model?: string): Promise<{ ok: boolean; detail: string }> {
  const useModel = model ?? channel.models[0];
  if (!useModel) return { ok: false, detail: "该渠道尚无可用模型，请先拉取模型列表" };
  try {
    if (channel.kind === "image") {
      if (channel.protocol === "anthropic") {
        return { ok: false, detail: "Anthropic 协议不支持绘图渠道" };
      }
      // 绘图测试成本较高，仅验证鉴权：拉模型列表
      await listModels(channel);
      return { ok: true, detail: "鉴权通过，绘图渠道可用" };
    }
    const result = await callChat(channel, useModel, [{ role: "user", content: "ping" }], { maxTokens: 16 });
    return { ok: true, detail: `连通成功，模型 ${result.model} 响应正常` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** 从模型列表中按用途过滤 */
export function filterModelsByKind(models: string[], kind: "chat" | "image"): string[] {
  const imagePattern = /image|dall-e|flux|sd|draw/i;
  if (kind === "image") return models.filter((m) => imagePattern.test(m));
  return models.filter((m) => !imagePattern.test(m) && !/audio|realtime|whisper|tts/i.test(m));
}
