# 预览链路启动与故障说明（3000 端口）

## 正常启动
```bash
npm run dev          # 开发预览：vite + hono dev-server，独占 :3000（strictPort）
# 生产验证：
npm run build && NODE_ENV=production node dist/boot.js
```

## 识别本项目的进程
只认这两条特征，**不凭端口号盲杀**：
```bash
# 开发预览进程（vite）
ps aux | grep -E "node_modules/.bin/vite" | grep -v grep
# 生产进程
ps aux | grep "node dist/boot.js" | grep -v grep
```
确认监听者身份：
```bash
ss -tlnp | grep :3000
# 预期：node .../node_modules/.bin/vite（dev）或 node dist/boot.js（生产）
# 两者都属本项目；其余命中 :3000 的进程与预览无关，不要动。
```

## 清理残留（只杀本项目）
```bash
pkill -f "node_modules/.bin/vite"   # 开发预览
pkill -f "node dist/boot.js"        # 生产
sleep 2 && ss -tlnp | grep :3000 || echo "3000 已空"
```

## 常见故障
| 现象 | 判定 | 处置 |
|---|---|---|
| `Blocked request. This host ("3000.proxy.internal") is not allowed` | vite Host 白名单缺失 | 确认 vite.config.ts 的 allowedHosts 含 3000.proxy.internal |
| `Port 3000 is already in use`（strictPort 报错退出） | 有旧实例占坑 | 按上表清理后重启；**不要**用 `strictPort: false` 绕过 |
| 预览 302→preview-403 页且 vite 日志零请求 | 代理↔沙箱隧道未建立 | 应用侧无阻塞（curl -H "Host: 3000.proxy.internal" localhost:3000 应 200）；在右侧关掉再开预览面板让平台重连 |
| 首页 200 但 API 404 | 误用了 `vite preview`（无 API） | preview 脚本必须是 `node dist/boot.js` |
