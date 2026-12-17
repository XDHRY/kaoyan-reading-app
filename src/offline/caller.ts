/**
 * 离线 tRPC caller 工厂：把整套 appRouter 搬进当前进程内执行（sql-js drizzle 后端）。
 * 浏览器内由 vite resolve.alias 生效：`../../api/queries/connection` → src/offline/connection.ts
 * （shim，getDb 只回离线实例）、`@db/schema` → api/db/schema-sqlite.ts（30 表镜像）。
 * node 测试（scripts/test-offline-caller.mjs）用 esbuild onResolve 插件做同样的替换后运行本模块，
 * 因此这里不要 import ./db（浏览器专用，顶部挂 window 监听）。
 *
 * ctx 构造：默认取 users.id=1 的本地占位用户（离线库构建时写入，role=admin），
 * 使 privateQuery/adminQuery 中间件在离线模式下放行全部登录/管理员功能。
 * CLI 可传 userId 切换调试身份；silent 用于避免污染 JSON 输出。
 */
import { createCallerFactory } from "@trpc/server/unstable-core-do-not-import";
import { appRouter } from "../../api/router";
import { getDb } from "../../api/queries/connection";
import { eq } from "drizzle-orm";
import { users } from "@db/schema";
import type { TrpcContext } from "../../api/context";

/**
 * 创建离线 caller（惰性：ctx 在首次调用时才解析，getDb 未初始化会以 tRPC 错误形态暴露）。
 * 返回的 proxy 支持单段含点路径：caller["passage.list"](input)。
 */
export interface OfflineCallerOptions {
  /** 模拟登录用户；默认 1（离线库内置 admin 占位用户） */
  userId?: number;
  /** 静默调试日志（CLI JSON 输出时置 true） */
  silent?: boolean;
}

export function createOfflineCaller(opts: OfflineCallerOptions = {}) {
  const factory = createCallerFactory()(appRouter);
  const userId = opts.userId ?? 1;
  return factory(async (): Promise<TrpcContext> => {
    const db = getDb();
    if (!opts.silent) console.log("[offline-caller] ctx built, getDb ok");
    const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
    return {
      req: new Request("http://offline.local/"),
      resHeaders: new Headers(),
      user: user ?? null,
      offline: true,
    };
  });
}
