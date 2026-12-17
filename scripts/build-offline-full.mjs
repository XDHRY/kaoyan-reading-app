#!/usr/bin/env node
/**
 * 一键构建离线库：db/dump.tar.gz → 临时目录 → SQL.gz → public/offline.db
 *
 * 复用 CI 的既定顺序，避免本地用户记四条命令，也避免 offline-build-core.ts
 * 依赖某台机器上的 Windows 绝对路径。
 *
 * 用法：node scripts/build-offline-full.mjs
 * 环境变量：OFFLINE_DUMP_PATH 可跳过解压，直接用已有 .sql.gz；
 *           OFFLINE_EMBED_KEYS=1 保留渠道密钥（仅私有离线包，勿提交产物）。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const TAR = path.join(ROOT, "db", "dump.tar.gz");

function run(cmd, args, opts = {}) {
  execFileSync(cmd, args, { stdio: "inherit", cwd: ROOT, ...opts });
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kaoyan-offline-"));
  try {
    let dumpPath = process.env.OFFLINE_DUMP_PATH;
    if (!dumpPath) {
      if (!fs.existsSync(TAR)) {
        throw new Error(`找不到 ${TAR}；请从 Release 下载数据库快照，或用 OFFLINE_DUMP_PATH 指定 .sql.gz`);
      }
      const partsDir = path.join(tmp, "parts");
      fs.mkdirSync(partsDir, { recursive: true });
      console.log(`[db:offline] 解压 ${path.relative(ROOT, TAR)} → ${partsDir}`);
      run("tar", ["-xzf", TAR, "-C", partsDir]);

      dumpPath = path.join(tmp, "offline.sql.gz");
      console.log("[db:offline] JSON 分片 → SQL.gz");
      run(process.execPath, [path.join(ROOT, "scripts", "dump-parts-to-sql-gz.mjs"), partsDir, dumpPath]);
      if (!fs.existsSync(dumpPath) || fs.statSync(dumpPath).size === 0) {
        throw new Error("SQL.gz 转换失败");
      }
    }

    console.log(`[db:offline] 生成 public/offline.db（dump=${dumpPath}）`);
    run(process.execPath, [path.join(ROOT, "scripts", "build-offline-db.mjs")], {
      env: { ...process.env, OFFLINE_DUMP_PATH: dumpPath },
    });

    const out = path.join(ROOT, "public", "offline.db");
    if (!fs.existsSync(out)) throw new Error("offline.db 未生成");
    const mb = (fs.statSync(out).size / 1024 / 1024).toFixed(2);
    console.log(`[db:offline] 完成：public/offline.db（${mb} MB）`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error("[db:offline] 失败：", e instanceof Error ? e.message : e);
  process.exit(1);
});
