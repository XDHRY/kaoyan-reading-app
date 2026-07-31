import type { Hono } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import fs from "fs";
import path from "path";

type App = Hono<{ Bindings: HttpBindings }>;

export function serveStaticFiles(app: App) {
  // 打包后 boot.js 位于 dist/，静态产物位于 dist/public；用绝对路径定位，
  // 避免生产环境 cwd 不同导致 SPA 回退 404（部署后子路由刷不开/白屏的常见根因）。
  const distPath = path.resolve(import.meta.dirname, "../dist/public");

  app.use("/assets/*", serveStatic({ root: "./dist/public" }));
  app.use("*", serveStatic({ root: "./dist/public" }));

  // SPA 回退：任何非 API 的 GET 且接受 HTML 的请求都回 index.html（含子路由刷新）
  app.notFound((c) => {
    const accept = c.req.header("accept") ?? "";
    const isApi = c.req.path.startsWith("/api/");
    if (isApi || !accept.includes("text/html")) {
      return c.json({ error: "Not Found" }, 404);
    }
    const indexPath = path.resolve(distPath, "index.html");
    const content = fs.readFileSync(indexPath, "utf-8");
    return c.html(content);
  });
}
