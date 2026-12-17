#!/usr/bin/env node
/**
 * CLI 端点覆盖率自检。
 *
 * 用正则解析 api/*Router.ts 里 createRouter({ ... }) 下的 procedure（publicQuery /
 * privateQuery / adminQuery），再扫描 cli/*.ts 中的引用（caller.<domain>.<proc> 以及
 * procedure(ctx.caller, "<domain>.<proc>")），输出未被任何 CLI 命令触达的端点。
 *
 * 退出码：缺失数为 0 → 0；否则 1。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(repoRoot, "api");
const cliDir = path.join(repoRoot, "cli");

/** router 变量名 → tRPC 顶层命名空间（与 api/router.ts 的挂载一致）。 */
const ROUTER_DOMAIN = {
  adminRouter: "admin",
  agentRouter: "agent",
  authRouter: "auth",
  channelRouter: "channel",
  knowledgeRouter: "knowledge",
  passageRouter: "passage",
  promptRouter: "prompt",
  essayRouter: "essay",
  exportRouter: "export",
  insightRouter: "insight",
  interactiveRouter: "interactive",
  userRouter: "user",
  vocabRouter: "vocab",
  wrongRouter: "wrong",
  methodRouter: "method",
  retroRouter: "retro",
  ticketRouter: "ticket",
};

function readProcedures() {
  const out = [];
  const files = fs.readdirSync(apiDir).filter((f) => /Router\.ts$/.test(f));
  for (const file of files) {
    const src = fs.readFileSync(path.join(apiDir, file), "utf8");
    const re = /export const ([A-Za-z0-9_]+Router) = createRouter\(\{/g;
    const starts = [];
    let m;
    while ((m = re.exec(src))) starts.push({ name: m[1], idx: m.index, bodyStart: re.lastIndex });
    for (let i = 0; i < starts.length; i++) {
      const { name, bodyStart } = starts[i];
      const domain = ROUTER_DOMAIN[name];
      if (!domain) continue;
      const body = src.slice(bodyStart, starts[i + 1] ? starts[i + 1].idx : src.length);
      for (const line of body.split("\n")) {
        // 只认 procedure 定义（值以 publicQuery/privateQuery/adminQuery 开头），
        // 避免把 interface 里的同缩进字段（如 channel: Channel;）误算成端点。
        const pm = line.match(/^ {2}([A-Za-z0-9_]+):\s*(publicQuery|privateQuery|adminQuery)\b/);
        if (pm) out.push(`${domain}.${pm[1]}`);
      }
    }
  }
  return out;
}

function readCliRefs() {
  const refs = new Set();
  const files = fs.readdirSync(cliDir).filter((f) => f.endsWith(".ts"));
  for (const file of files) {
    const src = fs.readFileSync(path.join(cliDir, file), "utf8");
    for (const m of src.matchAll(/caller\.([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)/g)) {
      refs.add(`${m[1]}.${m[2]}`);
    }
    for (const m of src.matchAll(/procedure\(\s*[^,]+,\s*"([A-Za-z0-9_]+\.[A-Za-z0-9_]+)"/g)) {
      refs.add(m[1]);
    }
  }
  return refs;
}

const procedures = readProcedures();
const refs = readCliRefs();
const missing = procedures.filter((p) => !refs.has(p));

console.log(`tRPC 端点总数：${procedures.length}`);
console.log(`CLI 已覆盖：${procedures.length - missing.length}`);
console.log(`缺失：${missing.length}`);
if (missing.length) {
  for (const p of missing) console.error(`  ✗ ${p}`);
  process.exit(1);
}
console.log(`✔ ${procedures.length}/${procedures.length}：CLI 已覆盖全部 tRPC 端点`);
