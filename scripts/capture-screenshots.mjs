#!/usr/bin/env node
/**
 * 用真实前端 bundle + headless Chrome 截取指定页面，输出到 docs/screenshots/。
 * 用法：node scripts/capture-screenshots.mjs [--db <offline.db>]
 * 前置：npm run build（需要 dist/public），public/offline.db 或 --db 指定的库。
 */
import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(repoRoot, "dist", "public");
const OUT = path.join(repoRoot, "docs", "screenshots");
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "kaoyan-shots-"));
const CHROME = process.env.CHROME_PATH || "google-chrome";
const APP_PORT = Number(process.env.PORT_APP || 8127);
const CDP_PORT = Number(process.env.PORT_CDP || 9337);
const WIDTH = 720;
const HEIGHT = 1280;

const argDb = process.argv.indexOf("--db");
const dbSource = argDb > 0 ? path.resolve(process.argv[argDb + 1]) : path.join(repoRoot, "public", "offline.db");
if (!fs.existsSync(dbSource)) {
  console.error(`缺少离线库：${dbSource}`);
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function prepare() {
  copyDir(DIST, WORK);
  fs.copyFileSync(dbSource, path.join(WORK, "offline.db"));
  const htmlPath = path.join(WORK, "index.html");
  let html = fs.readFileSync(htmlPath, "utf8");
  html = html.replace('<script type="module"', '<script>window.Capacitor={}</script>\n    <script type="module"');
  fs.writeFileSync(htmlPath, html);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".db": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ico": "image/x-icon",
  ".json": "application/json",
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://x");
      let p = decodeURIComponent(u.pathname);
      if (p === "/") p = "/index.html";
      let file = path.join(WORK, p);
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(WORK, "index.html");
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(APP_PORT, "127.0.0.1", () => resolve(server));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = () => rej(new Error("WS connect failed: " + url));
    });
    const c = new CDP(ws);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (!msg.id) return;
      const p = c.pending.get(msg.id);
      if (!p) return;
      c.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    };
    return c;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function launchChrome() {
  const profileDir = path.join(WORK, "profile");
  const proc = spawn(
    CHROME,
    [
      "--headless=new",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-sync",
      `--window-size=${WIDTH},${HEIGHT}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let page = null;
  for (let i = 0; i < 80; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      page = targets.find((t) => t.type === "page");
      if (page) break;
    } catch {}
    await sleep(200);
  }
  if (!page) {
    console.error("CDP 端口不可用");
    try { proc.kill("SIGKILL"); } catch {}
    process.exit(1);
  }
  return { proc, page };
}

const SHOTS = [
  {
    file: "02-home.png",
    route: "",
    marker: "纸上功夫",
    action: async (evalJs, sleep) => {
      await sleep(3000);
      await evalJs(`window.scrollTo(0, 0)`);
      await sleep(500);
    },
  },
  { file: "03-exam-library.png", route: "library", marker: "真题藏卷" },
  {
    file: "04-passages.png",
    route: "library",
    marker: "真题藏卷",
    action: async (evalJs, sleep) => {
      await evalJs(
        `(() => {
          const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('2020'));
          if (!btn) return false;
          btn.click();
          btn.scrollIntoView({ block: 'center' });
          return true;
        })()`,
      );
      await sleep(900);
      await evalJs(
        `document.querySelector('.archive-year-index')?.scrollIntoView({ block: 'start' })`,
      );
      await sleep(500);
    },
  },
  { file: "05-reading.png", route: "practice/1", marker: "长难句模式" },
  { file: "06-practice.png", route: "interactive/exam/1", marker: "每一步，你先来" },
  {
    file: "07-pipeline.png",
    route: "practice/1",
    marker: "还剩",
    action: async (evalJs, sleep) => {
      await evalJs(
        `document.querySelector('.safe-bottom-bar')?.scrollIntoView({ block: 'center' })`,
      );
      await sleep(700);
    },
  },
  { file: "08-wrong-questions.png", route: "wrong", marker: "错题本" },
  { file: "09-dunwu.png", route: "insight", marker: "顿悟室" },
  { file: "10-essay.png", route: "essay", marker: "作文工坊" },
  { file: "11-vocab.png", route: "vocab", marker: "生词本" },
  { file: "12-stats.png", route: "stats", marker: "学习统计" },
  { file: "13-ai-proposition.png", route: "generate", marker: "AI 出题" },
  { file: "14-settings.png", route: "settings", marker: "设置中心" },
  {
    file: "15-more.png",
    route: "",
    marker: "纸上功夫",
    action: async (evalJs, sleep) => {
      await evalJs(
        `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('更多'))?.click()`,
      );
      await sleep(800);
    },
  },
  { file: "16-history.png", route: "history", marker: "学习档案" },
  { file: "17-tickets.png", route: "tickets", marker: "工单中心" },
  { file: "18-prompts.png", route: "prompts", marker: "提示词资产" },
  { file: "19-admin.png", route: "admin", marker: "管理中心" },
  {
    file: "20-insight.png",
    route: "insight",
    marker: "错因概览",
    action: async (evalJs, sleep) => {
      await evalJs(
        `(() => {
          const tab = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '错因概览');
          if (!tab) return false;
          tab.click();
          tab.scrollIntoView({ block: 'start' });
          return true;
        })()`,
      );
      await sleep(900);
    },
  },
  { file: "21-sop.png", route: "sop", marker: "做题六步" },
  {
    file: "23-analysis.png",
    route: "practice/3",
    marker: "还剩",
    action: async (evalJs, sleep) => {
      await evalJs(
        `[...document.querySelectorAll('button')].filter((b) => b.textContent.trim().startsWith('[A]')).forEach((b) => b.click())`,
      );
      await sleep(700);
      await evalJs(
        `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('交卷 · AI 教练解析'))?.click()`,
      );
      for (let i = 0; i < 60; i++) {
        const done = await evalJs(`document.body.innerText.includes('官方判分')`);
        if (done) break;
        await sleep(500);
      }
      await evalJs(
        `(() => {
          const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('第 1 题 · AI 教练解析'));
          if (!btn) return false;
          if (btn.getAttribute('aria-expanded') === 'false') btn.click();
          btn.scrollIntoView({ block: 'start' });
          return true;
        })()`,
      );
      await sleep(900);
    },
  },
  {
    file: "22-sentence.png",
    route: "practice/5",
    marker: "长难句模式",
    action: async (evalJs, sleep) => {
      await evalJs(
        `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('长难句模式'))?.click()`,
      );
      await sleep(600);
      await evalJs(`(() => {
        const p = document.querySelectorAll('.reading-en p')[0];
        if (!p) return false;
        const spans = [...p.querySelectorAll('span.cursor-pointer')];
        spans[0]?.click();
        return true;
      })()`);
      await sleep(2600);
    },
  },
];

async function main() {
  if (!fs.existsSync(path.join(DIST, "index.html"))) throw new Error("dist/public 无 index.html，请先 npm run build");
  prepare();
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const { proc, page } = await launchChrome();
  const cdp = await CDP.connect(page.webSocketDebuggerUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: true,
  });

  const evalJs = async (expression) => {
    const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    return r.result?.value;
  };

  const only = process.env.ONLY;
  const shots = only ? SHOTS.filter((s) => s.route.includes(only) || s.file.includes(only)) : SHOTS;
  for (const shot of shots) {
    const url = `http://127.0.0.1:${APP_PORT}/${shot.route}`;
    console.log(`→ ${url}`);
    await cdp.send("Page.navigate", { url });
    let body = "";
    const deadline = Date.now() + 40000;
    while (Date.now() < deadline) {
      const r = await cdp.send("Runtime.evaluate", {
        expression: "document.body.innerText || ''",
        returnByValue: true,
      });
      body = String(r.result?.value ?? "");
      if (body.includes(shot.marker)) break;
      await sleep(400);
    }
    // 等异步数据落地（页面内的“载入中/加载中”消失）
    for (let i = 0; i < 25; i++) {
      const r = await cdp.send("Runtime.evaluate", {
        expression: "document.body.innerText || ''",
        returnByValue: true,
      });
      body = String(r.result?.value ?? "");
      if (!/载入中|加载中/.test(body)) break;
      await sleep(500);
    }
    await sleep(1500);
    if (typeof shot.action === "function") {
      await shot.action(evalJs, sleep);
      const probe = await evalJs(
        `(() => {
          const panel = document.querySelector('.reading-en .border-2');
          return JSON.stringify({ spans: [...document.querySelectorAll('.reading-en p span')].filter((s) => s.textContent.trim().length > 20).length, panel: panel ? panel.innerText.slice(0, 120) : null });
        })()`,
      );
      console.log(`   probe: ${probe}`);
    }
    const png = await cdp.send("Page.captureScreenshot", { format: "png" });
    const file = path.join(OUT, shot.file);
    fs.writeFileSync(file, Buffer.from(png.data, "base64"));
    console.log(`   ${shot.file} ${body.includes(shot.marker) ? "OK" : "MARKER MISS"} ${fs.statSync(file).size}B`);
  }

  cdp.close();
  try { proc.kill("SIGKILL"); } catch {}
  server.close();
  fs.rmSync(WORK, { recursive: true, force: true });
}

main().catch((e) => {
  console.error("[capture-screenshots] FATAL:", e);
  process.exit(1);
});
