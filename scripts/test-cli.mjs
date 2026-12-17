#!/usr/bin/env node
/**
 * kaoyan CLI 端到端测试。
 * 前置：npm run cli:build && public/offline.db 已生成（npm run db:offline）。
 * 使用临时 KAOYAN_CLI_HOME，不污染真实工作库与配置。
 */
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = path.join(repoRoot, "dist", "cli.mjs");
const seedPath = path.join(repoRoot, "public", "offline.db");

if (!fs.existsSync(cliPath)) {
  console.error(`缺少 ${cliPath}，请先运行 npm run cli:build`);
  process.exit(1);
}
if (!fs.existsSync(seedPath)) {
  console.error(`缺少 ${seedPath}，请先运行 npm run db:offline`);
  process.exit(1);
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), "kaoyan-cli-test-"));
const env = {
  ...process.env,
  KAOYAN_ROOT: repoRoot,
  KAOYAN_CLI_HOME: home,
  NO_COLOR: "1",
};
delete env.KAOYAN_LLM_BASE_URL;
delete env.KAOYAN_LLM_API_KEY;
delete env.KAOYAN_LLM_MODEL;
delete env.KAOYAN_LLM_PROTOCOL;

const results = [];

function invoke(args, timeout = 120_000) {
  const started = Date.now();
  const res = spawnSync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    timeout,
  });
  if (res.error) throw res.error;
  return { ...res, args, elapsed: Date.now() - started };
}

function runJson(args, timeout) {
  const res = invoke([...args, "--json"], timeout);
  if (res.status !== 0) {
    throw new Error(`命令失败：${args.join(" ")}（exit ${res.status}）\n${res.stderr || res.stdout}`);
  }
  try {
    return JSON.parse(res.stdout);
  } catch {
    throw new Error(`输出不是合法 JSON：${args.join(" ")}\nstdout=${res.stdout}\nstderr=${res.stderr}`);
  }
}

function test(name, fn) {
  const started = Date.now();
  try {
    fn();
    results.push({ name, pass: true });
    console.log(`PASS ${name} (${Date.now() - started}ms)`);
  } catch (error) {
    results.push({ name, pass: false, error });
    console.error(`FAIL ${name}\n  ${error?.message ?? error}`);
  }
}

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

test("help 与 version", () => {
  const help = invoke(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /用法/);
  const version = invoke(["--version"]);
  assert.equal(version.status, 0);
  assert.match(version.stdout.trim(), /^kaoyan \d+\.\d+\.\d+/);
});

test("doctor 体检", () => {
  const out = runJson(["doctor"]);
  assert.equal(out.ok, true, `doctor.ok=false：${JSON.stringify(out.checks)}`);
  assert.equal(out.counts.passages, 68);
  assert.equal(out.counts.questions, 340);
  assert.equal(out.counts.knowledge_cards, 16);
  assert.ok(out.counts.analyses > 0);
});

test("db verify 契约校验", () => {
  const out = runJson(["db", "verify"]);
  assert.equal(out.ok, true, `failures=${JSON.stringify(out.failures)}`);
  assert.deepEqual(out.failures, []);
});

test("passage list/show/search", () => {
  const list = runJson(["passage", "list"]);
  assert.equal(list.length, 68);
  const detail = runJson(["passage", "show", "1", "--with-answers"]);
  assert.equal(detail.passage.id, 1);
  assert.equal(detail.questions.length, 5);
  for (const q of detail.questions) assert.match(String(q.answer), /^[A-D]$/);
  const hits = runJson(["passage", "search", "the"]);
  assert.ok(Array.isArray(hits) && hits.length > 0, "搜索 the 应有结果");
});

test("knowledge/method 只读命令", () => {
  assert.ok(runJson(["knowledge", "list"]).length >= 16);
  assert.ok(runJson(["method", "clauses"]).length >= 64);
});

test("practice grade 判分并写入记录", () => {
  const out = runJson([
    "practice",
    "grade",
    "1",
    "--answers",
    "1=B,2=A,3=D,4=A,5=B",
  ]);
  assert.equal(out.ok, true);
  assert.equal(out.correct, 5);
  assert.equal(out.accuracy, 100);
  assert.deepEqual(out.skipped, []);
  const history = runJson(["practice", "history"]);
  assert.ok(history.length >= 1);
});

test("故意答错 → 错题本", () => {
  const out = runJson([
    "practice",
    "grade",
    "2",
    "--answers",
    "1=A,2=A,3=A,4=A,5=A",
  ]);
  assert.equal(out.ok, true);
  assert.ok(out.correct < 5, "全选 A 不应全对");
  const wrong = runJson(["wrong", "list", "--unmastered"]);
  assert.ok(wrong.length >= 1, "错题本应至少 1 题");
  const item = wrong[0];
  const passage = runJson(["passage", "list"]).find(
    (p) => p.year === item.year && p.textNo === item.textNo,
  );
  assert.ok(passage, "错题应能定位到原篇目");
  const detail = runJson(["passage", "show", String(passage.id), "--with-answers"]);
  const official = detail.questions.find((q) => q.qNo === item.qNo)?.answer;
  assert.match(String(official), /^[A-D]$/);
  const trick = official === "A" ? "B" : "A";
  const retried = runJson(["wrong", "retry", String(item.id), "--answer", trick]);
  assert.equal(retried.ok, false, "用错误答案重练应仍错");
  const mastered = runJson(["wrong", "unmaster", String(item.id)]);
  assert.ok(mastered);
  const removed = runJson(["wrong", "remove", String(item.id)]);
  assert.ok(removed);
});

test("stats 统计", () => {
  const out = runJson(["stats"]);
  assert.ok(out.totalQuestions >= 10);
  assert.ok(out.donePassages >= 2);
  assert.ok(Array.isArray(out.byType));
});

test("export backup 备份文件", () => {
  const outFile = path.join(home, "backup.json");
  const out = runJson(["export", "backup", "--out", outFile]);
  assert.equal(out.ok, true);
  assert.ok(fs.existsSync(outFile));
  const backup = JSON.parse(fs.readFileSync(outFile, "utf8"));
  assert.ok(Array.isArray(backup.practiceRecords) && backup.practiceRecords.length >= 2);
});

test("call 通用端点", () => {
  const list = runJson(["call", "passage.list"]);
  assert.equal(list.length, 68);
});

test("admin.overview 离线可用（JSON 列全部可解析）", () => {
  const out = runJson(["call", "admin.overview"]);
  assert.ok(out.totals.users >= 1);
  assert.ok(out.totals.analyses > 0);
});

test("pipeline run 使用离线解析缓存", () => {
  const out = runJson(["pipeline", "run", "1", "--no-llm", "--timeout", "90"], 180_000);
  assert.equal(out.timedOut, false);
  assert.equal(out.job.status, "done", `job=${JSON.stringify(out.job?.errorMsg)}`);
  assert.ok(out.job.payload);
});

test("practice batch 按官方答案批量判分", () => {
  const out = runJson(["practice", "batch", "--ids", "1-2", "--official", "--ephemeral"]);
  assert.equal(out.ok, true);
  assert.equal(out.requested, 2);
  assert.equal(out.saved, 2);
  assert.equal(out.failed, 0);
  assert.equal(out.accuracy, 100);
});

test("practice reveal 官方答案", () => {
  const out = runJson(["practice", "reveal", "1"]);
  assert.equal(out.items.length, 5);
  assert.equal(out.items[0].official, "B");
});

test("pref set/get + generate list", () => {
  const set = runJson(["pref", "set", "panel", "open"]);
  assert.equal(set.ok, true);
  const got = runJson(["pref", "get", "panel"]);
  assert.equal(got.value, "open");
  const list = runJson(["generate", "list"]);
  assert.ok(Array.isArray(list));
});

test("ticket 创建 / 列表 / 追问 / 关闭", () => {
  const created = runJson([
    "ticket",
    "create",
    "--title",
    "CLI 回归工单",
    "--content",
    "端到端测试创建",
    "--kind",
    "question",
  ]);
  assert.ok(created.id > 0);
  const list = runJson(["ticket", "list"]);
  const mine = list.find((t) => t.id === created.id);
  assert.ok(mine, "新建工单应出现在我的工单列表");
  const replied = runJson(["ticket", "reply", String(created.id), "--content", "补充说明"]);
  assert.equal(replied.ok, true);
  const closed = runJson(["ticket", "close", String(created.id)]);
  assert.equal(closed.ok, true);
  const detail = runJson(["ticket", "show", String(created.id)]);
  assert.equal(detail.ticket.status, "closed");
  assert.equal(detail.replies.length, 1);
});

test("channel / prompt / retro 查询与提示词保存", () => {
  const channels = runJson(["channel", "list"]);
  assert.ok(Array.isArray(channels));
  // 公开版不预置渠道；有渠道时必须只返回掩码
  if (channels.length > 0) assert.match(String(channels[0].apiKey), /\*\*\*\*/);
  const prompts = runJson(["prompt", "list"]);
  assert.ok(prompts.length >= 1);
  const role = prompts[0].agentRole;
  const saved = runJson(["prompt", "save", role, "--name", "CLI 测试版", "--content", "测试提示词内容"]);
  assert.ok(saved.id > 0);
  const shown = runJson(["prompt", "show", role]);
  assert.equal(shown.content, "测试提示词内容");
  const retro = runJson(["retro", "for", "1"]);
  assert.ok(Array.isArray(retro));
});

test("auth 注册 / 登录 / 找回 / 改资料 / 导出 / 注销", () => {
  const name = "cli-auth-user";
  const reg = runJson([
    "auth",
    "register",
    "--name",
    name,
    "--password",
    "secret123",
    "--question",
    "出生地",
    "--answer",
    "测试答案",
  ]);
  assert.equal(reg.user.name, name);
  const login = runJson(["auth", "login", "--name", name, "--password", "secret123"]);
  assert.ok(login.token.length > 20);
  const q = runJson(["auth", "recovery-question", "--name", name]);
  assert.equal(q.question, "出生地");
  const reset = runJson([
    "auth",
    "reset-password",
    "--name",
    name,
    "--answer",
    "测试答案",
    "--new-password",
    "secret456",
  ]);
  assert.equal(reset.user.name, name);
  const renamed = runJson(["auth", "update-profile", "--user", name, "--name", "cli-auth-user2"]);
  assert.equal(renamed.user.name, "cli-auth-user2");
  const exported = runJson([
    "auth",
    "export-data",
    "--user",
    "cli-auth-user2",
    "--out",
    path.join(home, "auth-user.json"),
  ]);
  assert.equal(exported.ok, true);
  assert.ok(fs.existsSync(path.join(home, "auth-user.json")));
  const removed = runJson([
    "auth",
    "delete-account",
    "--user",
    "cli-auth-user2",
    "--password",
    "secret456",
    "--yes",
  ]);
  assert.equal(removed.ok, true);
});

test("pipeline batch 离线缓存逐篇完成", () => {
  const out = runJson(
    ["pipeline", "batch", "--ids", "1-2", "--no-llm", "--timeout", "60", "--ephemeral"],
    180_000,
  );
  assert.equal(out.ok, true);
  assert.equal(out.done, 2);
  assert.equal(out.failed, 0);
  assert.equal(out.timedOut, 0);
});


test("llm setup/config 掩码与 0600", () => {
  const before = invoke(["llm", "config", "--json"]);
  assert.notEqual(before.status, 0, "未配置时 llm config 应失败");
  const saved = runJson([
    "llm",
    "setup",
    "--base",
    "http://127.0.0.1:1/v1",
    "--key",
    "sk-test-1234567890",
    "--model",
    "test-model",
  ]);
  assert.equal(saved.ok, true);
  const cfgFile = path.join(home, "config.json");
  assert.ok(fs.existsSync(cfgFile));
  assert.equal(fs.statSync(cfgFile).mode & 0o777, 0o600);
  const cfg = runJson(["llm", "config"]);
  assert.equal(cfg.model, "test-model");
  assert.match(cfg.apiKey, /\*\*\*\*/);
});

test("--ephemeral 不落盘", () => {
  const work = path.join(home, "work.db");
  assert.ok(fs.existsSync(work), "前置用例应已生成工作库");
  const before = sha256(work);
  const out = runJson([
    "practice",
    "grade",
    "3",
    "--answers",
    "1=A,2=A,3=A,4=A,5=A",
    "--ephemeral",
  ]);
  assert.equal(out.ok, true);
  assert.equal(sha256(work), before, "ephemeral 模式不应改动工作库");
  const reset = invoke(["db", "reset", "--ephemeral"]);
  assert.notEqual(reset.status, 0, "ephemeral 下 db reset 应被拒绝");
});

test("--readonly 不回写", () => {
  const work = path.join(home, "work.db");
  const before = sha256(work);
  const out = runJson([
    "practice",
    "grade",
    "4",
    "--answers",
    "1=A,2=A,3=A,4=A,5=A",
    "--readonly",
  ]);
  assert.equal(out.ok, true);
  assert.equal(sha256(work), before, "readonly 模式不应改动工作库");
});

test("user list / channel bindings / resolve", () => {
  const users = runJson(["user", "list"]);
  assert.ok(Array.isArray(users) && users.length >= 1, "用户列表应有数据");
  assert.ok(users[0].id >= 1);
  const bindings = runJson(["channel", "bindings"]);
  assert.ok(Array.isArray(bindings));
  const resolved = runJson(["channel", "resolve", "--role", "agent_solver"]);
  assert.ok(resolved === null || typeof resolved === "object", "无绑定时应返回 null 且正常退出");
});

test("insight list / problems / recommendation", () => {
  const list = runJson(["insight", "list"]);
  assert.ok(Array.isArray(list));
  const problems = runJson(["insight", "problems", "--limit", "3"]);
  assert.ok(Array.isArray(problems.items));
  assert.ok(problems.items.length <= 3);
  const rec = runJson(["insight", "recommendation"]);
  assert.ok(rec === null || typeof rec === "object");
});

test("agent records / analyses 查询", () => {
  const records = runJson(["agent", "records", "1"]);
  assert.ok(Array.isArray(records));
  const analyses = runJson(["agent", "analyses", "1"]);
  assert.ok(Array.isArray(analyses) && analyses.length > 0, "离线库应带解析缓存");
  const generated = runJson(["agent", "analyses", "1", "--kind", "generated"]);
  assert.ok(Array.isArray(generated));
});

test("auth logout 清本地会话", () => {
  const out = runJson(["auth", "logout"]);
  assert.equal(out.ok, true);
});

test("依赖 LLM 的 mutation 参数校验错误路径", () => {
  const cases = [
    [["agent", "locate", "1"], /--analysis|审题/],
    [["agent", "analyses", "1", "--kind", "bogus"], /--kind/],
    [["agent", "solve", "1", "--analysis", '@[{"qNo":1}]'], /--locate/],
    [["insight", "batch"], /--ids/],
    [["insight", "save"], /--content/],
    [["channel", "bind"], /--role|--channel/],
    [["channel", "resolve"], /--role/],
    [["method", "assoc-image", "1"], /--type|--kind/],
    [["user", "bogus"], /未知 user/],
  ];
  for (const [args, pattern] of cases) {
    const res = invoke(args);
    assert.notEqual(res.status, 0, `${args.join(" ")} 应以非 0 退出`);
    assert.match(`${res.stderr}${res.stdout}`, pattern, `${args.join(" ")} 错误信息应可读`);
  }
});

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过，临时目录 ${home}`);
if (failed.length) {
  for (const f of failed) console.error(`  ✗ ${f.name}`);
  process.exit(1);
}
fs.rmSync(home, { recursive: true, force: true });
