#!/usr/bin/env node
/**
 * 把 CLI 的真实输出渲染成终端风格截图 → docs/screenshots/24-cli.png
 * 用法：node scripts/capture-cli-screenshot.mjs
 * 前置：npm run cli:build
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(repoRoot, "dist", "cli.mjs");
const OUT = path.join(repoRoot, "docs", "screenshots", "24-cli.png");
const CDP_PORT = Number(process.env.PORT_CDP || 9338);

if (!fs.existsSync(CLI)) {
  console.error(`缺少 ${CLI}，请先运行 npm run cli:build`);
  process.exit(1);
}

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}
const CHROME = findChrome();
if (!CHROME) {
  console.log("[capture-cli] 未找到 Chrome/Chromium，跳过截图（可用 CHROME_PATH 指定）");
  process.exit(0);
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), "kaoyan-cli-shot-"));
const env = { ...process.env, KAOYAN_ROOT: repoRoot, KAOYAN_CLI_HOME: home, NO_COLOR: "1" };

function run(args) {
  const res = spawnSync(process.execPath, [CLI, ...args], { cwd: repoRoot, env, encoding: "utf8" });
  if (res.status !== 0) throw new Error(`CLI 失败：${args.join(" ")}\n${res.stderr}`);
  return res.stdout.trimEnd();
}

const sanitize = (s) => s.split(repoRoot).join("<repo>").split(home).join("<cli-home>");

const help = sanitize(run(["--help"]));
const doctor = sanitize(run(["doctor", "--ephemeral"]));
const batch = sanitize(run(["practice", "batch", "--ids", "1-3", "--official", "--ephemeral"]));

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const html = `<!doctype html>
<html><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 36px; background: radial-gradient(1200px 600px at 20% 0%, #1c2430, #0d1117 70%);
         font-family: "JetBrains Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace; color: #c9d1d9; }
  .head { display: flex; align-items: baseline; justify-content: space-between; margin: 0 6px 22px; }
  .title { font-size: 26px; color: #e6edf3; letter-spacing: .5px; }
  .title b { color: #58a6ff; font-weight: 700; }
  .sub { font-size: 14px; color: #8b949e; }
  .grid { display: grid; grid-template-columns: 1.06fr .94fr; gap: 22px; align-items: start; }
  .term { background: #0b0f14; border: 1px solid #21262d; border-radius: 12px; overflow: hidden;
          box-shadow: 0 18px 50px rgba(0,0,0,.45); }
  .bar { display: flex; gap: 8px; align-items: center; padding: 11px 14px; background: #161b22; border-bottom: 1px solid #21262d; }
  .dot { width: 11px; height: 11px; border-radius: 50%; }
  .r { background: #ff5f56; } .y { background: #ffbd2e; } .g { background: #27c93f; }
  .bar span { margin-left: 8px; font-size: 12px; color: #8b949e; }
  pre { margin: 0; padding: 18px 20px; font-size: 12.5px; line-height: 1.62; white-space: pre-wrap; word-break: break-word; }
  .cmd { color: #58a6ff; }
  .ok { color: #3fb950; }
  .dim { color: #8b949e; }
  .stack { display: grid; gap: 22px; }
</style></head>
<body>
  <div class="head">
    <div class="title"><b>kaoyan</b> · 考研阅读助手 CLI</div>
    <div class="sub">同一套业务代码，换一个终端入口 · 云电脑批量调试</div>
  </div>
  <div class="grid">
    <div class="term">
      <div class="bar"><i class="dot r"></i><i class="dot y"></i><i class="dot g"></i><span>bash — kaoyan --help</span></div>
      <pre>${esc(help)}</pre>
    </div>
    <div class="stack">
      <div class="term">
        <div class="bar"><i class="dot r"></i><i class="dot y"></i><i class="dot g"></i><span>bash — kaoyan doctor</span></div>
        <pre>${esc(doctor)}</pre>
      </div>
      <div class="term">
        <div class="bar"><i class="dot r"></i><i class="dot y"></i><i class="dot g"></i><span>bash — kaoyan practice batch</span></div>
        <pre>${esc(batch)}</pre>
      </div>
    </div>
  </div>
</body></html>`;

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kaoyan-cli-shot-profile-"));
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-gpu",
      "--hide-scrollbars",
      "--window-size=1310,940",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let spawnError = null;
  chrome.on("error", (e) => (spawnError = e));

  let page = null;
  for (let i = 0; i < 80; i++) {
    if (spawnError) throw new Error(`无法启动 Chrome：${spawnError.message}`);
    try {
      const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      page = targets.find((t) => t.type === "page");
      if (page) break;
    } catch {}
    await sleep(200);
  }
  if (!page) throw new Error("CDP 端口不可用");

  const cdp = await CDP.connect(page.webSocketDebuggerUrl);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1310,
    height: 940,
    deviceScaleFactor: 2,
    mobile: false,
  });
  const dataUrl = `data:text/html;base64,${Buffer.from(html, "utf8").toString("base64")}`;
  await cdp.send("Page.navigate", { url: dataUrl });
  await sleep(1200);

  const shot = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, Buffer.from(shot.data, "base64"));
  console.log(`[capture-cli] 已写入 ${path.relative(repoRoot, OUT)}`);

  cdp.close();
  try { chrome.kill("SIGKILL"); } catch {}
  fs.rmSync(profile, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(`[capture-cli] ${error.message}`);
  process.exit(1);
});
