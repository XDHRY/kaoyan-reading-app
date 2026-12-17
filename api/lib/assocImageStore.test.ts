import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import jpeg from "jpeg-js";
import {
  MAX_ASSOC_IMAGE_BYTES,
  assertImageDecodable,
  assocDataUrl,
  materializeAssocImage,
  materializeLegacyDataUrl,
  readAssocImage,
  saveAssocImage,
  sniffImage,
} from "./assocImageStore";

const fetchMock = vi.fn<typeof fetch>();
let testDir = "";

function pngBytes(): Buffer {
  const png = new PNG({ width: 2, height: 1 });
  png.data = Buffer.from([255, 0, 0, 255, 0, 0, 255, 255]);
  return PNG.sync.write(png);
}

function jpegBytes(): Buffer {
  return jpeg.encode({ width: 1, height: 1, data: Buffer.from([20, 40, 60, 255]) }, 90).data;
}

beforeEach(async () => {
  testDir = await fs.mkdtemp(path.join(os.tmpdir(), "assoc-image-test-"));
  process.env.ASSOC_IMAGE_DIR = testDir;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  delete process.env.ASSOC_IMAGE_DIR;
  if (testDir) await fs.rm(testDir, { recursive: true, force: true });
});

describe("联想图内容识别与解码", () => {
  it("PNG b64_json 按图片头识别并真实解码", async () => {
    const image = await materializeAssocImage({ b64: pngBytes().toString("base64") });
    expect(image.mime).toBe("image/png");
    expect(image.extension).toBe("png");
    expect(assocDataUrl(image).startsWith("data:image/png;base64,")).toBe(true);
  });

  it("旧缓存即使误标 PNG，也按 JPEG 文件头纠正 MIME", () => {
    const legacy = `data:image/png;base64,${jpegBytes().toString("base64")}`;
    const image = materializeLegacyDataUrl(legacy);
    expect(image.mime).toBe("image/jpeg");
    expect(assocDataUrl(image).startsWith("data:image/jpeg;base64,")).toBe(true);
  });

  it("只有图片头但内容损坏时拒绝入库", async () => {
    const corrupt = Buffer.concat([pngBytes().subarray(0, 8), Buffer.from("broken")]);
    await expect(materializeAssocImage({ b64: corrupt.toString("base64") })).rejects.toThrow();
  });

  it("空内容、非法 base64 与未知文件头均被拒绝", async () => {
    await expect(materializeAssocImage({ b64: "" })).rejects.toThrow("b64_json 或 url");
    await expect(materializeAssocImage({ b64: "@@@" })).rejects.toThrow("合法 base64");
    await expect(materializeAssocImage({ b64: Buffer.from("not an image").toString("base64") })).rejects.toThrow("不是可识别");
  });

  it("超过 12 MiB 的内容在解码前被拒绝", () => {
    const bytes = Buffer.alloc(MAX_ASSOC_IMAGE_BYTES + 1);
    expect(() => assertImageDecodable({ bytes, mime: "image/png", extension: "png" })).toThrow("大小超限或为空");
  });
});

describe("联想图 URL 与文件缓存", () => {
  it("公网 https 图片禁止重定向，并按流式内容校验", async () => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array(pngBytes()), { status: 200 }));
    const image = await materializeAssocImage({ url: "https://cdn.example.com/image.png" });
    expect(image.mime).toBe("image/png");
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe("manual");
  });

  it("localhost、内网与明文 http URL 在请求前被拒绝", async () => {
    for (const url of ["http://cdn.example.com/a.png", "https://localhost/a.png", "https://127.0.0.1/a.png", "https://192.168.1.2/a.png"]) {
      await expect(materializeAssocImage({ url })).rejects.toThrow("公网 https");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("重定向响应不被跟随", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://127.0.0.1/a.png" } }));
    await expect(materializeAssocImage({ url: "https://cdn.example.com/a.png" })).rejects.toThrow("下载失败 (302)");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("URL 下载超过上限时终止读取", async () => {
    fetchMock.mockResolvedValue(new Response(new Uint8Array(MAX_ASSOC_IMAGE_BYTES + 1), { status: 200 }));
    await expect(materializeAssocImage({ url: "https://cdn.example.com/huge.png" })).rejects.toThrow("上限");
  });

  it("文件缓存写后可读，路径穿越被拒绝", async () => {
    const material = await materializeAssocImage({ b64: pngBytes().toString("base64") });
    const stored = await saveAssocImage(material);
    expect(stored.imageRef).toMatch(/\.png$/);
    expect(stored.sizeBytes).toBe(material.bytes.length);
    expect(stored.sha256).toHaveLength(64);
    expect((await fs.stat(path.join(testDir, stored.imageRef))).size).toBe(material.bytes.length);
    const restored = await readAssocImage(stored.imageRef);
    expect(restored.bytes.equals(material.bytes)).toBe(true);
    expect(sniffImage(restored.bytes).mime).toBe("image/png");
    await expect(readAssocImage("../secret.png")).rejects.toThrow("引用非法");
  });
});
