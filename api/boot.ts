import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { HttpBindings } from "@hono/node-server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "./router";
import { createContext } from "./context";

const app = new Hono<{ Bindings: HttpBindings }>();

app.use(bodyLimit({ maxSize: 50 * 1024 * 1024 }));

/** 安全响应头（源站直出，不依赖 CDN）：CSP 放行内联样式（Tailwind 运行时类必需），脚本严格 self。
 *  嵌入策略分两类：
 *  - API/静态资源：frame-ancestors 'self' + X-Frame-Options: SAMEORIGIN，严格禁止外站嵌入；
 *  - HTML 页面：frame-ancestors 白名单 'self' + Kimi 系父页面（www.kimi.com / kimi.com / *.kimi.site），
 *    且不再发送 X-Frame-Options——按 MDN，frame-ancestors 存在时 XFO 被忽略，
 *    两者并存只会在旧实现上产生冲突；生产站点需要能被 Kimi 工作台 iframe 嵌入。 */
const CSP_BASE =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data: https://fonts.gstatic.com; object-src 'none'; base-uri 'self'";
const KIMI_ANCESTORS = "https://www.kimi.com https://kimi.com https://*.kimi.site";
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  const isHtml = (c.res.headers.get("content-type") ?? c.req.path).includes("text/html");
  if (isHtml) {
    c.header("Content-Security-Policy", `${CSP_BASE}; frame-ancestors 'self' ${KIMI_ANCESTORS}`);
    // HTML 不再发送 X-Frame-Options（frame-ancestors 已覆盖且优先，避免旧实现冲突）
  } else {
    c.header("Content-Security-Policy", `${CSP_BASE}; frame-ancestors 'self'`);
    c.header("X-Frame-Options", "SAMEORIGIN");
  }
});
app.use("/api/trpc/*", async (c) => {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext,
  });
});
app.all("/api/*", (c) => c.json({ error: "Not Found" }, 404));

export default app;

// 监听门槛：只要不是 vite 开发中间件模式（dev 由 vite.config 的 devServer 托管，不自行监听），
// 一律起监听。这样 `node dist/boot.js` 不带 NODE_ENV（部分发布平台的默认姿势）也能正常服务，
// 不会再静默退出导致"网站无法发布"。
if (process.env.NODE_ENV !== "development") {
  const { serve } = await import("@hono/node-server");
  const { serveStaticFiles } = await import("./lib/vite");
  serveStaticFiles(app);

  const port = parseInt(process.env.PORT || "3000");
  // 先起监听：平台健康检查立即通过，页面秒开；DB 自举在后台异步收敛，
  // 收敛失败只影响登录后的数据接口（返回 5xx 可重试），不再阻断整站首屏。
  serve({ fetch: app.fetch, port }, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });

  const { bootstrap } = await import("./lib/bootstrap");
  void bootstrap().catch((e) => {
    // 不退出进程：预览环境 DB 网络可能短暂不可达，保留静态服务能力，
    // 待下一次重启/部署再收敛（迁移全部幂等，重放安全）
    console.error("[bootstrap] 自举失败（静态站点仍可用）：", e instanceof Error ? e.message : e);
  });
}
