# 项目现状与下一步（STATUS）

> 更新日期：2026-12-18。本文回答三个问题：现在做到哪了、已知缺陷是什么、接下来做什么。
> 功能与使用见 [使用手册.md](使用手册.md) / [功能导览.md](功能导览.md)；命令行见 [CLI 使用指南.md](CLI%20使用指南.md)；开发约定见 [开发指南.md](开发指南.md)。

## 现状一句话

v5.13.0（2026-12-18 预发布）把视觉线、离线 APK、精简 CLI 与安全成果合并为统一线：真题库 / 五段式解析流水线 / 错题闭环 / 生词本 / 作文工坊 / AI 生题全部可用，CLI 覆盖 137 个端点；当前对外资产是未签名 debug APK，日常使用仍推荐 v5.12.6 签名版。

## 工程健康

- **CI 全绿**（2026-12-18 复核）：Node 22、离线数据库构建、CLI 端到端、Chromium 真实浏览器冒烟、Android 云端构建。
- **发布物现状**：v5.13.0 为预发布，仅提供 CI 产出的未签名 debug APK；v5.12.6 仍是签名稳定版（Latest）；Windows 构建停留在 v5.12.5。
- **历史快照清理**：2026-12-18 已重写 Git 历史，移除 v5.9 初版中的全量用户/会话/渠道快照；当前树与当前历史只保留内容表快照。旧 SHA 的 GitHub 缓存与 fork 副本需另行清理。
- **门禁**：`npm run check`（tsc）+ `npm run lint`（eslint）+ `npm test`（Vitest）+ `npm run build` 四绿；CI 另跑离线库构建、CLI 端到端测试与 Chromium 冒烟。
- **CLI**：`npm run cli` 提供不依赖 Web/MySQL 的精简命令行（复用离线 caller + SQLite），覆盖真题/判分/批量判分/五段式流水线/作文草稿/管理台/AI 出题/工单；`npm run cli:coverage` 137/137 端点覆盖自检 + `npm run cli:test` 27 组端到端断言 + `npm run cli:test:llm` 5 组 mock 模型断言，均已接入 CI。
- **CLI 真实模型联调（2026-12-17）**：在受控 OpenAI 兼容测试通道上 `llm test` 返回 200；`generate create` 产出 5 段/5 题；`practice diff` 约 40s 返回根因与学习建议。mock 测试之外的真实链路已验证，仓库不含任何通道地址或密钥。
- **测试**：`verifier/v1/` 边界套件 137 项 + 核心 API 76 项 + 补充 40 项可随时全量跑（不触发真实 LLM）；Vitest 现有 8 个测试文件 / 79 例（限速器、判分、中间件守卫、渠道策略、联想图存储、质量门、LLM 客户端契约），「0 tests」在 CI 计为红灯；CLI 另有 27 组端到端测试（含批量判分、批量流水线、工单闭环、agent 解析历史、insight 感悟/习题）。
- **安全**：npm audit **0 告警**（2026-09-18：overrides 统一 esbuild@^0.28.1 + uuid@^11.1.1，替代破坏性 `audit fix --force`；构建/测试/类型三绿验证）；第三方依赖已建立可缓存 vendor 边界。

## 已知缺陷 / 技术债

| 事项 | 严重度 | 说明 |
|---|---|---|
| ~~npm audit 剩余 7 项~~ ✅ 已清零 | - | 2026-09-18 通过 package.json `overrides` 修复（esbuild 统一 0.28.x、uuid 升 11.x），issue #2 可关闭 |
| 单元测试覆盖仍偏薄 | 中 | Vitest 已覆盖限速器、判分、中间件守卫、渠道策略、联想图存储与质量门（8 文件 / 79 例）；核心 router 的大部分写路径仍依赖 Python 边界套件与 CLI 端到端测试间接覆盖 |
| Windows 桌面版依赖本机 MySQL 8 | 中 | 普通用户需先装数据库（或设 `KYSOP_MYSQL_BIN`），是桌面版最大上手门槛；APK 与 Web 自部署无此问题 |
| 无 iOS 客户端 | 低 | iPhone/iPad 只能走 Web 自部署；Capacitor iOS 工程未排期 |
| v5.13.0 仅有 debug APK | 中 | 未签名，不能作为正式分发；签名构建完成前，日常使用请装 v5.12.6 |
| Windows 构建停留在 v5.12.5 | 低 | 尚未用统一线重打 Windows 包；桌面版仍需本机 MySQL 8 |
| 旧 SHA 缓存与 fork 副本 | 中 | 历史已重写，但 GitHub 可能仍按旧 commit SHA 提供缓存，1 个外部 fork 也可能保留旧历史；需 GitHub Support 与 fork 所有者配合清理 |
| 无英语二内置真题 | 低 |  workaround 已写入 FAQ（用 AI 生题模拟）；版权口径决定不能随意收编 |

## 下一步（建议优先级）

1. **扩展 Vitest 覆盖**：优先渠道中台路由选择、备份导入、作文状态机——这些是「改坏了用户立刻有感」且目前主要靠 CLI 端到端兜底的地方。
2. **桌面版数据库体验**：评估免装方案（内置 MySQL 便携化 / SQLite 桌面料），消除 Windows 版最大门槛。
3. **CLI 能力补齐**：把作文逐段接力、管理台批量操作等剩余界面能力继续 CLI 化，并补充 `--json` 批量报告。
4. **v5.13 正式化**：完成签名 APK 与 Windows 包，重新跑发布后回归，再把预发布转为 Latest。
