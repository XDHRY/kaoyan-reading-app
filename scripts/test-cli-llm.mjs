#!/usr/bin/env node
/**
 * CLI 的 LLM 路径端到端测试：本地起一个 OpenAI 兼容 mock 服务，
 * 验证 llm test / generate / practice diff / essay 草稿全流程 / retro create。
 * 不依赖任何真实模型或密钥。
 * 前置：npm run cli:build
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = path.join(repoRoot, "dist", "cli.mjs");
if (!fs.existsSync(cliPath)) {
  console.error(`缺少 ${cliPath}，请先运行 npm run cli:build`);
  process.exit(1);
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), "kaoyan-cli-llm-"));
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
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      results.push({ name, pass: true });
      console.log(`PASS ${name}`);
    })
    .catch((error) => {
      results.push({ name, pass: false, error });
      console.error(`FAIL ${name}\n  ${error?.message ?? error}`);
    });
}

function invoke(args, timeout = 120_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], { cwd: repoRoot, env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`超时：${args.join(" ")}`));
    }, timeout);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

async function runJson(args, timeout) {
  const res = await invoke([...args, "--json"], timeout);
  if (res.status !== 0) {
    throw new Error(`命令失败：${args.join(" ")}（exit ${res.status}）\n${res.stderr || res.stdout}`);
  }
  try {
    return JSON.parse(res.stdout);
  } catch {
    throw new Error(`输出不是合法 JSON：${args.join(" ")}\nstdout=${res.stdout}\nstderr=${res.stderr}`);
  }
}

const outline = {
  outline: [
    { para: 1, purpose: "描述图画", points: ["总体趋势", "关键数据"], keyExpressions: ["witness a steady rise", "from 2015 to 2019"] },
    { para: 2, purpose: "分析原因", points: ["社会需求", "公共服务"], keyExpressions: ["be attributed to", "in response to"] },
    { para: 3, purpose: "总结建议", points: ["个人行动", "长期坚持"], keyExpressions: ["call for", "in the long run"] },
  ],
  wordTarget: "160~200 词",
  tips: "趋势判断必须锚定年份。",
};

const generated = {
  paragraphs: ["Mock paragraph one with enough words.", "Mock paragraph two.", "Mock paragraph three."],
  questions: [1, 2, 3, 4, 5].map((qNo) => ({
    qNo,
    stem: `Mock question ${qNo}?`,
    qType: "detail",
    options: ["Alpha", "Beta", "Gamma", "Delta"],
    answer: ["A", "B", "C", "D", "A"][qNo - 1],
    design: "mock",
  })),
};

function replyFor(system, user) {
  if (user.includes("Reply with exactly")) return "OK";
  if (system.includes("生成写作提纲")) return outline;
  if (system.includes("逐段撰写作文段落")) {
    return {
      paragraph: "This is a mock essay paragraph generated for the CLI end-to-end test with enough words.",
      highlights: [{ en: "enough words", zh: "足够词数", why: "满足长度要求" }],
      note: "mock paragraph",
    };
  }
  if (system.includes("命题官")) return generated;
  if (system.includes("命题研究员")) {
    return {
      rootCause: "comprehend",
      aiReasoning: "AI 把转折句读反了。",
      officialLogic: "官方依据转折后的主句。",
      userTakeaway: "先抓转折词再下结论。",
    };
  }
  if (system.includes("阅卷组长")) {
    return {
      score: 14,
      maxScore: 20,
      overall: "Mock review overall.",
      dimensions: [{ name: "content", zh: "内容", score: 4, max: 6, comment: "mock" }],
      annotations: [],
      corrections: [],
      highlights: [],
      modelParagraph: "Mock model paragraph.",
      modelEssay: "Mock model essay.",
      summary: "Mock summary.",
    };
  }
  return { items: [] };
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url?.endsWith("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "mock-chat", object: "model" }] }));
    return;
  }
  if (req.method === "POST" && req.url?.endsWith("/chat/completions")) {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      let body = {};
      try { body = JSON.parse(raw); } catch {}
      const messages = body.messages ?? [];
      const system = String(messages.find((m) => m.role === "system")?.content ?? "");
      const user = String(messages.find((m) => m.role === "user")?.content ?? "");
      const content = JSON.stringify(replyFor(system, user));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "mock-1",
          object: "chat.completion",
          model: body.model ?? "mock-chat",
          choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
          usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
        }),
      );
    });
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: { message: "not found" } }));
});

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/v1`;

  await test("llm setup + test", async () => {
    const saved = await runJson(["llm", "setup", "--base", base, "--key", "sk-mock-1234567890", "--model", "mock-chat"]);
    assert.equal(saved.ok, true);
    const out = await runJson(["llm", "test"]);
    assert.equal(out.ok, true, JSON.stringify(out));
  });

  let generatedId = 0;
  await test("generate create / practice", async () => {
    const created = await runJson(["generate", "create", "--topic", "远程办公", "--difficulty", "medium"]);
    assert.ok(created.id > 0);
    assert.equal(created.set.questions.length, 5);
    generatedId = created.id;
    const practiced = await runJson(["generate", "practice", String(generatedId), "--answers", "1=A,2=B,3=C,4=D,5=A"]);
    assert.equal(practiced.total, 5);
    assert.equal(practiced.score, 5);
  });

  await test("practice diff", async () => {
    const out = await runJson(["practice", "diff", "1", "--q", "1", "--ai", "B", "--official-answer", "D"]);
    assert.equal(out.diff.rootCause, "comprehend");
    const cached = await runJson(["practice", "diff", "1", "--q", "1", "--ai", "B", "--official-answer", "D"]);
    assert.equal(cached.cached, true);
  });

  let essayId = 0;
  await test("essay 草稿全流程 + 批改", async () => {
    const started = await runJson([
      "essay",
      "draft-start",
      "--prompt",
      "Directions: Write an essay based on the picture about online education.",
      "--type",
      "picture",
    ]);
    assert.equal(started.state.outline.length, 3);
    const outlined = await runJson(["essay", "draft-outline", String(started.id)]);
    assert.equal(outlined.state.step, "drafting");
    const written = await runJson(["essay", "draft-write-all", String(started.id)]);
    assert.equal(written.state.paragraphs.length, 3);
    const finished = await runJson(["essay", "draft-finish", String(started.id), "--title", "Mock 作文"]);
    assert.ok(finished.essayId > 0);
    essayId = finished.essayId;
    const review = await runJson(["essay", "review", String(essayId)]);
    assert.equal(review.score, 14);
  });

  await test("retro create（错题定制卷）", async () => {
    await runJson(["practice", "grade", "1", "--answers", "1=A,2=A,3=A,4=A,5=A"]);
    const out = await runJson(["retro", "create", "--passage", "1", "--note", "推断题总想太多"]);
    assert.ok(out.id > 0);
    assert.ok(out.generatedId > 0);
    const list = await runJson(["retro", "for", "1"]);
    assert.ok(Array.isArray(list));
  });

  server.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} 通过，临时目录 ${home}`);
  if (failed.length) {
    for (const f of failed) console.error(`  ✗ ${f.name}`);
    process.exit(1);
  }
  fs.rmSync(home, { recursive: true, force: true });
}

main().catch((error) => {
  server.close();
  console.error(error);
  process.exit(1);
});
