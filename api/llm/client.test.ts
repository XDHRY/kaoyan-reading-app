import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Channel } from "@db/schema";
import { callImage, testChannel } from "./client";

const fetchMock = vi.fn<typeof fetch>();

function imageChannel(): Channel {
  return {
    id: 9001,
    name: "mock-image",
    kind: "image",
    protocol: "openai",
    baseUrl: "https://example.invalid/v1",
    apiKey: "test-placeholder",
    models: ["image-test-model"],
    reasoningEffort: null,
    config: { retries: 0, timeoutSec: 2 },
    enabled: true,
    isDefault: false,
    userId: 999,
    createdAt: new Date(0),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("callImage 响应契约", () => {
  it("HTTP 200 + data=[] 明确失败，不再假成功", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [] }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).rejects.toThrow("绘图接口未返回图片");
  });

  it("HTTP 200 + 首项空对象明确失败并给出字段摘要", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [{}] }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).rejects.toThrow("缺少有效 b64_json/url");
  });

  it("HTTP 200 + data[0]=null 明确失败", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [null] }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).rejects.toThrow("绘图接口未返回图片");
  });

  it("兼容 OpenAI 标准 b64_json", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [{ b64_json: "aGVsbG8=" }] }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).resolves.toEqual({ b64: "aGVsbG8=", url: undefined });
  });

  it("兼容 OpenAI 标准 https url", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [{ url: "https://cdn.example.com/image.png" }] }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).resolves.toEqual({ b64: undefined, url: "https://cdn.example.com/image.png" });
  });

  it("拒绝 file 等非 HTTP 图片 URL", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [{ url: "file:///etc/passwd" }] }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).rejects.toThrow("缺少有效 b64_json/url");
  });

  it("HTTP 401 保留状态码与鉴权错误，不暴露堆栈", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { message: "INVALID_API_KEY" } }, 401));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).rejects.toThrow("绘图调用失败 (401): INVALID_API_KEY");
  });

  it("HTTP 500 非 JSON 响应也返回稳定错误", async () => {
    fetchMock.mockResolvedValue(new Response("upstream unavailable", { status: 500 }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).rejects.toThrow("绘图调用失败 (500)");
  });

  it("HTTP 200 非 JSON 响应按未返回图片处理", async () => {
    fetchMock.mockResolvedValue(new Response("<html></html>", { status: 200 }));
    await expect(callImage(imageChannel(), "image-test-model", "dot")).rejects.toThrow("绘图接口未返回图片");
  });
});

describe("绘图渠道默认自检", () => {
  it("鉴权/模型列表通过只算部分通过，不宣称实际出图成功", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [{ id: "image-test-model" }] }));
    const result = await testChannel(imageChannel());
    expect(result).toEqual({ ok: true, partial: true, detail: "鉴权/模型列表通过（尚未验证实际出图）" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/v1/models");
  });
});
