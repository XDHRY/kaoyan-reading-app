#!/usr/bin/env node
/**
 * 构建精简 CLI：cli/main.ts → dist/cli.mjs
 *
 * 与离线 APK 使用同一套编译期 alias：
 * - `queries/connection` → src/offline/connection.ts（sql.js 后端）
 * - `@db/schema` → api/db/schema-sqlite.ts（SQLite 表镜像）
 * 这样 CLI 与 App 共用完整 tRPC router，而不是另写一套业务逻辑。
 */
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "dist", "cli.mjs");

async function main() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, "cli", "main.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    outfile: OUT,
    sourcemap: false,
    logLevel: "warning",
    external: ["sql.js"],
    banner: {
      js: "import { createRequire } from 'module';const require = createRequire(import.meta.url);",
    },
    plugins: [
      {
        name: "offline-alias",
        setup(build) {
          build.onResolve({ filter: /queries\/connection$/ }, (args) => ({
            path: path.join(ROOT, "src", "offline", "connection.ts"),
            namespace: args.namespace,
          }));
          build.onResolve({ filter: /^@db\/schema$/ }, () => ({
            path: path.join(ROOT, "api", "db", "schema-sqlite.ts"),
          }));
        },
      },
    ],
  });
  const kb = (fs.statSync(OUT).size / 1024).toFixed(0);
  // 构建日志走 stderr，避免污染 `npm run cli -- ... --json` 的 stdout
  console.error(`[cli:build] ${path.relative(ROOT, OUT)}（${kb} KB）`);
}

main().catch((e) => {
  console.error("[cli:build] 失败：", e);
  process.exit(1);
});
