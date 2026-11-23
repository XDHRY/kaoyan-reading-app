import devServer from "@hono/vite-dev-server"
import path from "path"
const __dirname = import.meta.dirname
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    devServer({ entry: "api/boot.ts", exclude: [/^\/(?!api\/).*$/] }),
    inspectAttr(), react()],
  server: {
    host: "0.0.0.0",
    port: 3000,
    // 3000 被占用时明确失败，绝不悄悄转到 3001——预览代理固定连 3000，
    // 静默换端口会让代理命中旧进程/旧配置（此前"预览打不开"的诱因之一）。
    strictPort: true,
    // Kimi 右侧预览经内部代理转发，Host 为 3000.proxy.internal；Vite 7 默认拒绝
    // 非白名单 Host，必须显式放行，否则请求在 Host 检查处被拦截（Blocked request）。
    allowedHosts: ["3000.proxy.internal"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@contracts": path.resolve(__dirname, "./contracts"),
      "@db": path.resolve(__dirname, "./db"),
      "db": path.resolve(__dirname, "./db"),
    },
  },
  envDir: path.resolve(__dirname),
  build: {
    outDir: path.resolve(__dirname, "dist/public"),
    emptyOutDir: true,
  },
});
