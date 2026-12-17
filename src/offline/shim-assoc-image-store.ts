/**
 * 浏览器/离线包的 assocImageStore 替身。
 *
 * 真实实现（api/lib/assocImageStore.ts）依赖 node:fs / node:path / pngjs / jpeg-js，
 * 只应在服务端（Node / esbuild 后端包）运行。离线 WebView 通过 offlineLink 复用整套
 * tRPC router，模块加载时会把 assocImageStore 一并拉进浏览器 bundle——这里提供同签名
 * 替身，保证加载不崩；联想图生成本身需要联网 LLM，离线调用会得到明确错误。
 */

export const MAX_ASSOC_IMAGE_BYTES = 12 * 1024 * 1024;

export interface GeneratedImageInput {
  b64?: string;
  url?: string;
}

export interface MaterializedImage {
  bytes: Uint8Array;
  mime: string;
  extension: "png" | "jpg" | "webp" | "gif";
}

export interface StoredAssocImage {
  imageRef: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
}

function unavailable(): never {
  throw new Error("离线模式不支持联想图文件存储（联想图生成需要联网模型渠道）");
}

export function sniffImage(_bytes: Uint8Array): Pick<MaterializedImage, "mime" | "extension"> {
  return unavailable();
}

export function assertImageDecodable(_image: MaterializedImage): void {
  unavailable();
}

export async function materializeAssocImage(_input: GeneratedImageInput): Promise<MaterializedImage> {
  return unavailable();
}

export async function saveAssocImage(_image: MaterializedImage): Promise<StoredAssocImage> {
  return unavailable();
}

export async function readAssocImage(_imageRef: string): Promise<MaterializedImage> {
  return unavailable();
}

export function assocDataUrl(_image: MaterializedImage): string {
  return unavailable();
}

export function materializeLegacyDataUrl(_dataUrl: string): MaterializedImage {
  return unavailable();
}
