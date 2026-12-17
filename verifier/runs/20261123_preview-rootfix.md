# run: 预览发布根因修复 + 全量代码体检（2026-11-23）
- boot.ts 监听门槛 env.isProduction → NODE_ENV!=="development"：不带环境变量启动不再静默退出
- package.json preview: vite preview → node dist/boot.js（前者无 API 且抢占 3000）
- repo.bundle 移出 public/：发布产物 65MB → 312KB
- MMKG 渠道换血：gpt-5.5 全系及 -low/-medium/-high/-xhigh 变体名已退役，换 8 个实测 200 裸名；种子(seed.ts)与现存库同步
- 死绑定治理：18 条 gpt-5.5* 绑定改指；sentence_parser/vocab_lookup/agent_crosscheck 从死 key 千问渠道改回 MMKG；admin 17 条个人绑定删除回退全局
- chatJson 429/5xx 退避 2s/5s → 15s/40s（账号池级限流窗口分钟级）
- .env.example 补 PORT / ADMIN_PASSWORD
- 回归：v59_verify 12/12 全过（流水线 275s）；roleplay_v59 三角色全过（含绘图渠道 base64 出图）；admin 手工流水线五段 220s
