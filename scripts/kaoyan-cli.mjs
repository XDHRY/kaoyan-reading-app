#!/usr/bin/env node
/**
 * CLI 启动器：按需构建 dist/cli.mjs，然后以项目根为 KAOYAN_ROOT 运行。
 * 用法：npm run cli -- <命令>  /  或 npm link 后直接 kaoyan <命令>
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLE = path.join(ROOT, "dist", "cli.mjs");
const BUILD = path.join(ROOT, "scripts", "build-cli.mjs");

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|json)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function needsBuild() {
  if (process.env.KAOYAN_CLI_REBUILD === "1") return true;
  if (!fs.existsSync(BUNDLE)) return true;
  const builtAt = fs.statSync(BUNDLE).mtimeMs;
  const watched = [
    ...walk(path.join(ROOT, "cli")),
    ...walk(path.join(ROOT, "api")),
    ...walk(path.join(ROOT, "contracts")),
    path.join(ROOT, "src", "offline", "caller.ts"),
    path.join(ROOT, "src", "offline", "connection.ts"),
    path.join(ROOT, "src", "offline", "patch-sqljs.ts"),
    path.join(ROOT, "src", "offline", "repair.ts"),
  ];
  return watched.some((file) => fs.existsSync(file) && fs.statSync(file).mtimeMs > builtAt);
}

if (needsBuild()) {
  const built = spawnSync(process.execPath, [BUILD], { stdio: "inherit", cwd: ROOT });
  if (built.status !== 0) process.exit(built.status ?? 1);
}

const run = spawnSync(process.execPath, [BUNDLE, ...process.argv.slice(2)], {
  stdio: "inherit",
  cwd: process.cwd(),
  env: { ...process.env, KAOYAN_ROOT: ROOT },
});
if (run.error) {
  console.error("[kaoyan-cli] 启动失败：", run.error.message);
  process.exit(1);
}
process.exit(run.status ?? 1);
