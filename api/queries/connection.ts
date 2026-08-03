import { drizzle } from "drizzle-orm/mysql2";
import { env } from "../lib/env";
import * as schema from "@db/schema";
import * as relations from "@db/relations";

const fullSchema = { ...schema, ...relations };

let instance: ReturnType<typeof drizzle<typeof fullSchema>>;

export function getDb() {
  if (!instance) {
    // mysql2 默认连接建立无上限等待：预览环境网络不可达时会让每个请求悬挂数分钟。
    // 15s 快速失败让接口立即报 5xx（前端可重试），而不是把请求者吊死。
    instance = drizzle(env.databaseUrl, {
      mode: "planetscale",
      schema: fullSchema,
      connection: { connectTimeout: 15_000 },
    });
  }
  return instance;
}
