import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import jpeg from "jpeg-js";

/** 联想图文件存储：DB 只留引用；正文仍按既有 API 以 data URL 返回，兼容前端与旧缓存。 */
export const MAX_ASSOC_IMAGE_BYTES = 12 * 1024 * 1024;
const storeDir = () => process.env.ASSOC_IMAGE_DIR ?? path.join(process.cwd(), "data", "assoc-images");

export interface GeneratedImageInput {
  b64?: string;
  url?: string;
}

export interface MaterializedImage {
  bytes: Buffer;
  mime: string;
  extension: "png" | "jpg" | "webp" | "gif";
}

export interface StoredAssocImage {
  imageRef: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
}

export function sniffImage(bytes: Buffer): Pick<MaterializedImage, "mime" | "extension"> {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { mime: "image/png", extension: "png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", extension: "jpg" };
  }
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mime: "image/webp", extension: "webp" };
  }
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))) {
    return { mime: "image/gif", extension: "gif" };
  }
  throw new Error("绘图接口返回的内容不是可识别的 PNG/JPEG/WebP/GIF 图片");
}

/** 真实解码 PNG/JPEG；WebP/GIF 先做强格式头校验（当前绘图渠道实测为 PNG/JPEG）。 */
export function assertImageDecodable(image: MaterializedImage): void {
  const { bytes, mime } = image;
  if (bytes.length === 0 || bytes.length > MAX_ASSOC_IMAGE_BYTES) {
    throw new Error(`图片大小超限或为空（${bytes.length} 字节，上限 ${MAX_ASSOC_IMAGE_BYTES}）`);
  }
  if (mime === "image/png") {
    const decoded = PNG.sync.read(bytes);
    if (!decoded.width || !decoded.height || !decoded.data.length) throw new Error("PNG 图片解码后为空");
    return;
  }
  if (mime === "image/jpeg") {
    const decoded = jpeg.decode(bytes, { maxMemoryUsageInMB: 128, maxResolutionInMP: 64 });
    if (!decoded.width || !decoded.height || !decoded.data.length) throw new Error("JPEG 图片解码后为空");
  }
}

function decodeBase64(raw: string): Buffer {
  const value = raw.trim();
  const dataUrl = /^data:([^;,]+)?;base64,(.*)$/s.exec(value);
  const encoded = (dataUrl?.[2] ?? value).replace(/\s+/g, "");
  if (!encoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
    throw new Error("绘图接口返回的 b64_json 不是合法 base64 图片");
  }
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length) throw new Error("绘图接口返回了空图片");
  return bytes;
}

function assertPublicImageUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("绘图接口返回了非法图片 URL");
  }
  const h = url.hostname.toLowerCase();
  if (
    url.protocol !== "https:" || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h === "::1" || h.startsWith("fe80:")
  ) {
    throw new Error("图片 URL 必须为公网 https 地址");
  }
  return url;
}

async function readLimited(res: Response): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_ASSOC_IMAGE_BYTES) throw new Error(`图片超过 ${MAX_ASSOC_IMAGE_BYTES} 字节上限`);
  if (!res.body) throw new Error("图片 URL 返回了空响应");
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ASSOC_IMAGE_BYTES) {
      await reader.cancel();
      throw new Error(`图片超过 ${MAX_ASSOC_IMAGE_BYTES} 字节上限`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)), total);
}

/** 将 b64_json 或 url 统一为已校验、可解码的本地字节；url 只在服务端安全下载，不依赖前端跨域。 */
export async function materializeAssocImage(input: GeneratedImageInput): Promise<MaterializedImage> {
  let bytes: Buffer;
  if (input.b64?.trim()) {
    bytes = decodeBase64(input.b64);
  } else if (input.url?.trim()) {
    const url = assertPublicImageUrl(input.url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    let res: Response;
    try {
      res = await fetch(url, { signal: controller.signal, redirect: "manual", headers: { "User-Agent": "Mozilla/5.0" } });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`图片 URL 下载失败 (${res.status})`);
    bytes = await readLimited(res);
  } else {
    throw new Error("绘图接口未返回 b64_json 或 url");
  }
  if (bytes.length > MAX_ASSOC_IMAGE_BYTES) throw new Error(`图片超过 ${MAX_ASSOC_IMAGE_BYTES} 字节上限`);
  const format = sniffImage(bytes);
  const image = { bytes, ...format };
  assertImageDecodable(image);
  return image;
}

export async function saveAssocImage(image: MaterializedImage): Promise<StoredAssocImage> {
  const dir = storeDir();
  await fs.mkdir(dir, { recursive: true });
  const imageRef = `${randomUUID()}.${image.extension}`;
  const target = path.join(dir, imageRef);
  try {
    await fs.writeFile(target, image.bytes, { flag: "wx" });
  } catch (e) {
    throw new Error(`图片文件写入失败：${e instanceof Error ? e.message : String(e)}`);
  }
  return {
    imageRef,
    mime: image.mime,
    sizeBytes: image.bytes.length,
    sha256: createHash("sha256").update(image.bytes).digest("hex"),
  };
}

export async function readAssocImage(imageRef: string): Promise<MaterializedImage> {
  if (!/^[a-f0-9-]+\.(png|jpg|webp|gif)$/i.test(imageRef) || path.basename(imageRef) !== imageRef) {
    throw new Error("图片缓存引用非法");
  }
  const target = path.join(storeDir(), imageRef);
  const stat = await fs.stat(target);
  if (!stat.isFile() || stat.size > MAX_ASSOC_IMAGE_BYTES) throw new Error("图片缓存文件缺失或超限");
  const bytes = await fs.readFile(target);
  const format = sniffImage(bytes);
  const image = { bytes, ...format };
  assertImageDecodable(image);
  return image;
}

export function assocDataUrl(image: MaterializedImage): string {
  return `data:${image.mime};base64,${image.bytes.toString("base64")}`;
}

/** 旧缓存仍内嵌 data URL：读出时按真实图片头纠正 MIME，不要求迁移旧数据。 */
export function materializeLegacyDataUrl(dataUrl: string): MaterializedImage {
  if (!dataUrl.startsWith("data:")) throw new Error("旧缓存不是合法 data URL");
  const bytes = decodeBase64(dataUrl);
  if (bytes.length > MAX_ASSOC_IMAGE_BYTES) throw new Error("旧缓存图片超过大小上限");
  const image = { bytes, ...sniffImage(bytes) };
  assertImageDecodable(image);
  return image;
}
