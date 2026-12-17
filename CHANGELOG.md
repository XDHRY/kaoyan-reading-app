## v5.13.0 — 2026-12-18（统一线 · 隐私加固）

- **历史线并集**：以 `feat/offline-cli` 的离线直跑 / 精简 CLI / 安全加固为基线，合并 `main` 的电影级山水长卷、18 张 AI 古风真迹、联想图 `assocImageStore`、质量门 `qualityGate` 与 `channel.testImage`；两条无共同祖先的历史线在 `integration/unified` 完成并集。
- **后端取新**：联想图管线、质量门 v6（methodRefs 白名单 + 定位契约 + 定向修复）、绘图响应严格校验与 `partial` 自检语义取 main；SQLite 先查后改、`updatedAt` 手动刷新、CapacitorHttp / `redirect:"error"`、`channelPolicy` SSRF/CORS 白名单保留 feat。
- **新增精简 CLI**（`npm run cli`）：复用离线 caller + SQLite，支持体检、真题、判分、统计、五段式解析流水线、错题/生词/作文、备份导入、任意 tRPC 端点直调与 LLM 渠道调试；`--json` 机器可读，`--ephemeral`/`--readonly` 隔离。
- **CLI 批量能力**：`practice batch` 支持 `--official` / `--answers-file` / `--dry-run`，一次跑完整库判分；`pipeline batch` 逐篇跑解析并汇总成功/失败，适合云电脑大规模调试。
- **CLI 作文草稿全流程**：`essay draft-start/outline/write/write-all/revise-outline/revise-para/confirm-para/status/finish/remove` 与 `essay material-save/material-remove`，与 App 的接力写作共用同一状态机。
- **CLI 管理台**：`admin overview/users/user/reset-password/reset-recovery/user-data/clear-user/delete-user/settings/set/clause/tickets/ticket-reply/notice/notice-remove`；删除与凭据重置强制 `--yes`。
- **CLI 覆盖其余功能**：`generate create/list/show/practice`（AI 出题与判分）、`ticket list/show/create/reply/close/notices`（工单与公告）、`pref get/set`、`practice reveal/diff/diffs`（官方答案与 AI-官方差异分析）、`channel list/test/test-image/models/add-model/create/update/remove`（渠道全生命周期）、`prompt list/show/save`（提示词版本）、`retro for/create`（复盘定制卷）、`auth me/site-info/register/login/recovery-question/reset-password/change-password/change-recovery/update-profile/export-data/delete-account`（账号全流程）。
- **浏览器回归跨平台**：`test-offline-browser.mjs` / `test-app-level.mjs` 自动探测 Linux/macOS/Windows 的 Chrome/Chromium，未安装时跳过而不是崩溃。
- **CLI 端点全覆盖**：并入 feat `8c90eb5`，CLI 补齐 137 个 tRPC procedure（含 `channel.testImage`），新增 `scripts/check-cli-coverage.mjs` 与 `npm run cli:coverage`（缺失即失败）；`npm run cli:test` 串联覆盖率自检 + 27 组端到端断言（含 batch 判分/流水线、工单闭环、agent 解析历史、insight 感悟/习题、渠道绑定），已接入 GitHub Actions。
- **CLI LLM 路径测试**：新增 `scripts/test-cli-llm.mjs`（5 组，内置 OpenAI 兼容 mock 服务）：llm setup/test、generate 命题+判分、practice diff 缓存、essay 草稿全流程+批改、retro 定制卷，`npm run cli:test:llm` 已接入 CI，无需真实密钥。
- **离线库数据修复（P0）**：修正 dump 转 SQL 时 `sqlUnescape` 的二次解码缺陷——JSON 文本里的 `\n` 曾被还原成裸换行，导致 2 条 `analyses.payload` 非法、离线管理台总览永久「载入中」；重建 `public/offline.db` 后 JSON 列全部可解析。
- **文档对齐**：统一「SOP 六步法」与「五段式解析流水线」的表述；修正 API 前缀 `/api/trpc` 与端点数（公开 17 / 私有 105 / 管理 15）；更新设置路径为「API 节点 / 智能体模型绑定」。
- **截图补齐**：新增学习档案、工单中心、提示词资产、管理台、错因概览、SOP 图谱 6 张真实界面截图，并更新功能导览。
- **隐私与仓库卫生（重要）**：`db/dump.tar.gz` 改为纯内容脱敏快照（62 MB → 0.6 MB），剔除用户、会话、口令哈希、个人记录与渠道记录；种子不再内置任何第三方中转站地址或密钥，改由 `SEED_CHANNEL_*` 环境变量注入；删除内部协作记录与过时的真实链路脚本；文档清理私人端点与本机路径。
- **发布工程**：`.github/workflows/ci.yml` 触发分支放宽到 `release/**`、`feat/**`、`integration/**`；新增 `npm run shots` 截图流水线；修复 ESM 包内 `module.exports` 导致的云端构建失败。
- **双端发布物**：v5.13.0 提供签名 release APK（沿用 v5.12.6 证书，可直接覆盖升级）与 Windows 便携 / 安装包；新增 `.github/workflows/windows-build.yml` 在 `windows-latest` 打包，`dist:win` 显式 `--publish never`；补齐 `build/icon.ico` 品牌图标。
- **历史清理**：重写 Git 历史，移除 v5.9 初版全量快照中的用户、会话、口令哈希、个人记录与渠道数据；当前分支 / tag 仅保留脱敏内容快照，旧 SHA 缓存与 fork 副本需 GitHub Support 与 fork 所有者配合清理。

---

## v5.12.6 — 2026-12-17（安全加固 · 渠道 URL SSRF 边界）

对应发布：`考研阅读助手 v5.12.6 —— 安全加固`

- **渠道安全**：隔离渠道 URL 与密钥策略；拒绝 base URL 中的凭据；禁用自动重定向；覆盖凭据 URL 与归一化 IP 绕过场景，新增 SSRF 边界单测。
- **测试补强**：锁定 `officialOf` 官方答案优先判分；补齐 tRPC 认证三级守卫；Vitest 首批覆盖 API 限速器，0 tests 计为红灯。
- **依赖安全**：通过 `overrides` 清零 npm audit 告警（esbuild / uuid）。
- **交付**：Android 公共版 APK（v5.12.6）；Windows 安装包仍为 v5.12.5，本次未重建。
- **签名变更（重要）**：v5.12.6 使用新的 Android 签名证书，不能覆盖安装 v5.12.5。升级前请在「个人中心 → 导出数据」备份，卸载旧版后安装新 APK。签名材料不入库，由维护者在私有环境保管。

---

## v5.12.5 — 2026-08-16（输入校验加固 · 持续测试 29 轮）

对应发布：`考研阅读助手 v5.12.5 —— 输入校验加固`

- **纯空格输入校验全闭环**（持续测试第 13~24 轮发现并修复）：
  - `vocab.lookup` 生词查义：纯空格词被拒绝（trim 后空词不入库）
  - 账号体系 5 处 `name`（注册/登录/找回第一步/重置密码/改资料）：纯空格昵称被拒绝
  - AI 出题 `topic` 与作文工坊 6 字段（prompt/note×2/content/title）：纯空格提示词不再进入 LLM
  - 复盘自评 `myReflection`：纯空格不落库
  - 管理/渠道/提示词/诊断 4 路由 13 字段（渠道名/apiKey/模型名/提示词名与内容/诊断内容等）：统一加 trim 校验
- **离线测试回归**：caller 32 + db 17 + browser 7 = 56 PASS；live 真实 API 连续多轮 22 PASS / 0 FAIL（五段解析/作文工坊/生词配图/诊断书/渠道全链路）
- **四端交付物**：公共/私有 × APK/EXE（公共版零内嵌密钥，私有版仅本地分发，与 v5.12.4 机制一致）

### v5.12.5 后续（2026-08-16 同日）

- **仓库转公有**：README 中英双份加徽章（CI/License/Release/PRs）+ 4 张模拟器界面截图（docs/screenshots/）+ 版本同步 + CODE_OF_CONDUCT；commit `28c91de` 后经 Settings 转 **PUBLIC**
- **安全清理（GitHub 密钥告警处置）**：`verifier/` 测试脚本与 `docs/测试指南.md` 曾硬编码默认口令（`KyAdmin#****`、`Test#****`）与假 key（`sk-***testkey***`）触发 GitHub Secret Scanning 告警；全部替换为 `CHANGE_ME_*`/`FAKE_KEY_*` 占位符，并用 `git filter-repo --replace-text` 重写全部 git 历史 + force push（`592f524`），告警列表已清空。**真实渠道密钥与 keystore 密码从未入库**，无需轮换；生产代码本就用随机密码（`api/lib/bootstrap.ts`）。
- 截图修正：README 首页图原误用空白加载页，已替换为真实首页（`5412a0f`）

---

# 更新日志（CHANGELOG）

本项目遵循「纸上功夫·精进」的迭代节奏：每个版本先有方案（`verifier/PLAN_*.md`），再有实现，最后有验收记录（`verifier/runs/`）。本文件汇总各版本的核心变更，细节可回溯到对应方案与验收记录。

版本号规则：`v5.x` 为功能版本，每个功能版本必须全量回归 + 部署模拟通过才算交付。

---

## v5.12.4 — 2026-08-16（公私有版密钥分离 · 隐私安全）

对应发布：`考研阅读助手 v5.12.4 —— 公私有版密钥分离 · 隐私安全`

- **四端交付物拆分**：同一版本同时产出 公共/私有 × APK/EXE 四类构建物——
  - 公共 APK / 公共 EXE（便携 + 安装版）：**不内嵌任何作者 API 密钥**，由使用者自行在「设置 → API」中填写（渠道/模型/密钥全图形化配置）。
  - 私有 APK / 私有 EXE：仅本地分发，内嵌作者渠道（APK 经 `OFFLINE_EMBED_KEYS=1` 构建；EXE 经 `desktop/.env` 注入），**永不发布到 GitHub**。
- **EXE 密钥机制重构**：`desktop/main.js` 新增 `resolveEnvVar()`，从 asar 根 `.env` 读取私有渠道密钥环境变量注入子进程；`.env` 已从 electron-builder `files` 排除，公共版不含密钥、私有版本地注入。版本号对齐 5.11.0 → 5.12.4（ProductVersion / versionCode=51204）。
- **安全审计**：GitHub 全部 Release 资产与 git 历史（两仓库全分支）逐层解包筛查，无真实密钥残留；v5.12.3 遗留的旧 5.11.0 EXE 资产已从 Release 移除。
- **隐私声明**：README 新增「交付物与隐私」章节——公共版密钥自填、私有版仅本地、数据留存本地。
- **APK 生图显示修复**：AI 生成图（联想图/生词配图）在 Android WebView 上「生成成功但显示空白」。新增 `src/lib/imageBlob.ts`（`dataUrlToBlobUrl`），把超大 base64 data URL 转为 Blob URL 渲染，规避 Chromium 对长 data URL 的解码限制；应用到联想图、生词配图、反馈/工单/管理端截图共 5 处显示点。同步重建四端产物。

---

## v5.12.3 — 2026-08-15（离线 APK 修复版 + Windows 桌面版）

对应发布：`考研阅读助手 v5.12.3 —— 离线 APK 修复版 + Windows 桌面版`

- **离线 APK 修复版**：修复离线判分链路（sql.js 后端稳定性），公共版 APK 重新发布；误上传的私有 APK（内嵌密钥）已从 Release 撤回。
- **Windows 桌面版发布**：Electron 便携版 + Setup 安装版，桌面端功能与 APK 对齐（仪表盘 / SOP 图谱 / 真题库 / 错题本 / 顿悟室 / 生词本 / 作文工坊 / 统计 / 档案 / AI 出题）。
- **文档体系**：README 中英双语互链，补齐 LICENSE（MIT）/ SECURITY / CONTRIBUTING / issue / PR 模板；CI 增加 `workflow_dispatch` 手动触发。

---

## v5.12.2 — 2026-08-14（移动端 APK 独立使用 · 云部署一键化）

对应发布：`发布 v5.12.2——离线 APK：后端整体内置，无需服务器`

- **移动端 APK 独立使用**：接入 Capacitor 打包 Android 壳（`capacitor.config.json`、`android/`、`@capacitor/*` 依赖）；APK 的 WebView origin `capacitor://localhost` 已纳入后端 CORS 默认白名单（`api/boot.ts`），配合公网后端「IP + 非标端口直连」即可独立使用，无需任何 CORS 配置。
- **云服务器一条命令部署**：新增 `deploy/cloud-init.sh`（Ubuntu/Debian）——装 Docker → 克隆分支 `packaging/exe-apk` → 交互式生成 `.env`（管理员密码必填）→ `docker compose up -d --build` → 健康等待 → 数据恢复指引；幂等可重跑。`docs/部署指南.md` 同步新增「云部署一条命令」与 CORS/备案/IP 直连要点。
- **部署资产修复**：
  - `docker-compose.yml`：库名统一为 `kaoyan_reading`；`DATABASE_URL` 与 MySQL 口令改从 `.env` 读取并带默认值；端口参数化 `${APP_PORT:-3000}` / `${DB_PORT:-3306}`；app 服务加健康检查（`node -e fetch /api/trpc/ping`，`start_period` 60s，覆盖异步自举窗口）；新增 `restore` 一次性服务（`--profile restore run --rm restore`，容器内数据还原入口）；`CORS_ORIGINS` 透传。
  - `Dockerfile`：runner 镜像补 `scripts_restore_dump.mjs`，供 restore 服务使用。
  - `.dockerignore`：排除 `db/dump.tar.gz`、`db/dump_parts/`（镜像瘦身约 150MB，restore 时按需宿主机挂载）、`release/`、`android/`、`verifier/runs/`。
  - `.env.example`：补全 `ADMIN_PASSWORD` / `CORS_ORIGINS` / `PORT` / `APP_PORT` / `DB_PORT` 及 `MYSQL_*`，中文注释说明 APK 场景无需 `CORS_ORIGINS`。
- **CI 修复**：`scripts/test-offline-api-live-core.ts` 修复 2 处 ESLint 违规（`no-unused-expressions`、`no-empty`），构建恢复全绿。

---

## v5.11 — 2026-08-08（安全加固 · 排序内存修复 · 边界测试 137 项 · 文档体系补全）

对应验收：`verifier/runs/20260808_v511.md`

- **SSRF 防护加固（安全）**：`channelRouter.assertSafeBaseUrl` 拦截 6 类此前可绕过的内网变体——`[::1]`、`[0:0:0:0:0:0:0:1]`、`[::ffff:127.0.0.1]`（及 Node URL 规范化的 hex 映射如 `[::ffff:7f00:1]`）、链路本地 `[fe80::1]`、尾点 `localhost.`；判定逻辑统一为「去方括号 + 去尾点」后再做 IPv6 回环 / `fe[89ab]:` 前缀 / IPv4 映射段（hex 解码）检查。实测 20 种内网变体全拦截、公网（IPv4/IPv6/172.32.0.1）正常放行。
- **analysisList 排序内存修复（缺陷）**：`ORDER BY created_at` 叠加 SELECT 大 JSON `payload` 列触发 MySQL filesort 溢出，19 行数据即 500「Out of sort memory」。修复：`analyses` 表新增复合索引 `idx_analyses_source_ref_created(source, passageId, createdAt)`（迁移 0006，启动幂等应用）。
- **边界测试 137 项**：新增 `verifier/v1/test_boundary_v6.py`，9 大域覆盖——A 认证矩阵（98 私有端点游客 401 + 15 管理端点 401/403）、B zod 边界 81 项、C SSRF 22 变体、D 并发/幂等、E 降级/空列表、F 异常输入、G XSS/注入、H 合法边界、I 数据隔离；不触发真实 LLM。
- **文档体系补全**：新增 `docs/使用手册.md`（使用者功能导览）、`docs/测试指南.md`（套件清单/运行命令/覆盖矩阵/新增断言规范）、`docs/API 概览.md`（全部 tRPC 端点 + 权限等级 + zod 边界表）、`docs/开发指南.md`（环境搭建/构建/迁移/回退 + 编码方法论）；`docs/架构说明.md` 补「安全设计」节；`AGENTS.md` 补「编码方法论（PonyTAIL）」节。
- **编码方法论落地**：引入 PonyTAIL 懒惰阶梯（YAGNI → 复用 → 标准库 → 最小代码），本轮修复均遵循「最短 diff、修根因」原则。
- 验收：门禁三绿（tsc/lint/build）+ 全量回归（test_v5_api 76/76、verify_extra 40/40、roleplay 32/32、quality 92/92、流水线全过、边界 137/137）。

---

## v5.9 — 2026-08-05（解题提速 · 拆句提质 · API 设置一目了然）

对应方案：`verifier/PLAN_v58.md` 用户原话要点；验收记录：`verifier/runs/20260805_v59.md`

- **解题超时根治**：流水线 solve 阶段从「批量 5 题一次调用」改为「逐题调用 + `payload.solveParts[qNo]` 每题落库」，实现断点续跑与阶段内心跳；校验官单次复核不重跑。实测 solve 阶段从 382~459s+ 降至 **143~166s**，全程 343s。
- **拆句教练提质**：`SENTENCE_PARSE_FALLBACK` 重写——新增「意群串联·考场顺读法」（3~5 步顺读流程）+ 7 条拆句铁律（禁标点单独成段、冒号后整句保留、主干=最短完整句等）；前端渲染对应区块；旧缓存按新提示词重拆。
- **API 绑定透查**：探针渠道证明个人绑定全链生效（resolve 9 角色 + 拆句 + 流水线 11/11）；修复 agentRouter.solve 校验官漏传 userId、顶栏 ModelSwitcher 未传 personal 等绑定错乱。
- **API 设置界面改造**：新增 `channel.routeMap`（每角色实际路由+来源徽标：个人覆盖/全站绑定/默认回落）与 `channel.setBindings`（批量保存）；绑定面板改为草稿式编辑 + 「保存绑定配置」+「一键套用到全部对话角色」。
- **跟我练键名兼容**：双拼写兼容 `questionAnalysis/locateResult` 与 `qAnalysis/locate`，修复新流水线归档下「可用但无参照」问题。
- 验收：`v59_verify.py` 11/11、`binding_v59.py` 11/11、`apisettings_v59.py` 8/8、`ui_apisettings_v59.py` 14/14、`roleplay_v59.py` 三角色全过、全量回归绿。

## v5.8 — 2026-08-05（阅读体验修复 + 任务可控 + 生图入 SOP + 提示词提质）

对应方案：`verifier/PLAN_v58.md`；验收记录：`verifier/runs/20260805_v58.md`

- **长难句置顶跳转修复**：废弃固定遮罩弹层，改为**原位内联展开**——点击的句子下方就地插入拆解面板（加载/结果/错误三态），再点其他句自动收起上一个，阅读位置感不丢失（scrollY 实测不变）。
- **解析任务卡死可控**：状态机扩展 `running/paused/done/error/cancelled`（迁移 0005）；新增 `pausePipeline`/`resumePipeline`/`cancelPipeline` 端点；执行器每阶段写库前回读控制信号；`pipelineStatus`/`activeJob` 对僵尸 running 做心跳判定（>10min 静止自动转 error）；前端面板增加「⏸ 暂停 / ■ 停止 / ▶ 继续 / 断点重试」。
- **AI 生图脱离 SOP**：废弃「水墨结构图」，重构为两个独立按钮的可选联想图：**全文景象联想图**（提炼 gist+topic+logicFlow 为具象场景）与**核心词汇连锁图**（关键词节点与关系边，因果/对比/递进/例证）；缓存复用 `analyses` 表。
- **AI 生题历史入口**：HistoryPage 生成题行直达 `/generate/set/:id`，恢复解析。
- **统计分源**：`agent.stats` 增加 `bySource`（exam/generated 各自交卷/判分/正确率/近7天/题型分布）；统计页主模块 + 两个子模块卡；个人中心同款三栏。
- **跨段/全篇定位**：`agent_locator` 输出契约扩展 `paraNos[]`（可跨段）、主旨题支持 `scope="全篇"`；定位句允许两句并列；前端兼容多段渲染。
- **三名师提示词提质**：逻辑派（唐迟式：先复述定位句再比对）、定位派（颉斌斌式：逐词对应、范围宁小勿大）、语境派（何凯文式：上下文窗口 ±1 句）；solver 输入改为「定位句+上下文+题干」，methodRefs 降为可选佐证。
- **工单推断调整**：交卷限速 10→30 次/窗（「操作太频繁」×5 工单）；v5.8 致歉公告上线。
- 验收：160+ 项全绿（含真实 LLM `pipeline_v58` 9/0）。

## v5.7 — 2026-08-03（作文全链路根因修复）

验收记录：`verifier/runs/20260803_v57.md`

- 作文模块 6 个漏洞根因修复：guided 缺 invalidate、末段闸门、进化编辑框同步、auto 同路径、批改加厚、短题目校验。
- 草稿丢弃机制；真人级 UI 测试 22/0 + 边界 26/26 + 五套回归全绿。

## v5.6 — 2026-08-03（双模式写作 + 名师提示词）

验收记录：`verifier/runs/20260803_v56.md`

- 作文「假推进」根因修复（容错提取）+ 同类排查 `extractItems`。
- **双模式写作**：接力引导（分步状态机）/ 一气呵成（自动全篇）+ 按批改意见进化。
- 名师提示词提质；52 过 0 挂三角色 + 全量回归绿。

## v5.5 — 2026-08-03（全站前端大排摸）

验收记录：`verifier/runs/20260803_v55.md`

- **反馈印收编**：全局浮动反馈印组件删除，反馈表单内嵌个人中心「反馈与工单」区；学习页面零浮动件。
- 逐页巡检修复：真题库警示复读去重（按年份仅首卡展示）、移动端页脚遮挡（mb-28）、窄屏印章动画禁用、顶栏 14 项减至 12 项（低频管理项移入用户菜单）。
- 双端 17 路由控制台零报错。

## v5.4 — 2026-08-03（第七期公告 · 全站八路审览）

验收记录：`verifier/runs/20260803_v54.md`

- 首页横幅摘要化（72 字截断 + 「公告榜 →」链接）。
- 游客点横幅默认落「公告榜」页签（不再被签到门挡住）。
- 测试套件自清污染公告；服务重启中断量规任务按生命周期设计自动续跑（92/92）。
- 全站八路审览全绿。

## v5.3 — 2026-08-03（工单与公告中心）

验收记录：`verifier/runs/20260803_v53.md`；标准：`verifier/v5/CRITERIA.md`

- 四张新表（`tickets`/`ticket_replies`/`ticket_attachments`/`announcements`）+ 迁移 0004，幂等应用。
- 浮动反馈印（marker.io/ybug 式）：截图客户端压缩 ≤400KB base64 落库，零文件系统依赖；`statusLog` 追加式「处理路线」；公告历期留档 + 首页横幅同步。
- 零新第三方依赖；FAB 仅登录可见。

## v5.2 — 2026-08-03（三角色全功能遍历 + 使用手册）

验收记录：`verifier/runs/20260803_v52.md`；标准：`verifier/v4/CRITERIA.md`

- 三个虚拟角色（小满/老纪/阿筱）全功能遍历 36 断言全绿。
- 使用手册栏目（`/manual`）上线；92 条质量量规回归 92/92。

## v5.1 — 2026-07-31（定制卷 + 跟我练）

- 定制卷（复用 `generatedSets` 载体，只加不改）与「跟我练」参与式解题模式。
- `test_v51_api` 35 断言（定制卷/跟我练）、`smoke_v51` 15 项。

## v5.0 / v1 — 2026-07-30（初版：六阶段解题流水线）

方案文档：`考研传统阅读助手-方案定稿.md`、`考研传统阅读助手-v3方案.md`、`考研阅读助手-v5顶级方案.md`

- React 19 + Vite + Tailwind（水墨古风）前端；Hono + tRPC 11 + Drizzle ORM + MySQL/TiDB 后端。
- **六阶段解题流水线**（审题/定位/解题/校验/解析/归档），LLM 渠道中台（多模型绑定、密钥仅存服务端）。
- 核心功能：真题库（含官方答案优先判分 `officialOf`）、SOP 条款、错题本、生词本、AI 生题、统计、沉浸模式、深色模式、自动草稿。
- 数据库 29 张表 + 幂等迁移 + 种子语料（`db/final_corpus.json`）。
- v5 顶级方案确立 6 大根因修复框架（判分事实源/任务生命周期/错误不静默/认证矩阵/布局/凭证解耦），后续版本按 S0-S10 顺序实施。

---

## v5.10 — 2026-08-08（GitHub 交付 · 时区/构建门禁/快照还原 18 处缺陷修复）

对应验收：`verifier/runs/20260808_v510.md`（含经验总结与回退指引）

- **时区根治（重大）**：drizzle `planetscale` 模式下 TIMESTAMP 按 UTC 解析，会话时区为 +8 的实例会整体偏大 8 小时，导致**僵尸任务心跳判定失效、永不识别**。修复：mysql2 连接显式 `timezone:"Z"`，并要求 MySQL 实例以 UTC 启动（`docker-compose.yml` 与 `docs/部署指南.md` 同步）。
- **依赖镜像源修复**：`package-lock.json` 258 处失效镜像 `npm.mirrors.msh.team` 全部改回官方 `registry.npmjs.org`（否则 `npm ci` 无限重试）。
- **构建门禁清零**：tsc strict（erasableSyntaxOnly/未用变量/类型收窄）与 eslint（行尾全角空格、未用 `eslint-disable` 指令、`any` 窄化）共 17 项问题修复，`npm run check` / `npm run lint` / `npm run build` 三绿。
- **快照还原加固**：`scripts_restore_dump.mjs` 导入前按 `SHOW COLUMNS` 对齐列，跳过 dump 中废弃列；`vocab_items.image` 由 `text` 改为 `longtext`（TEXT 64KB 存不下 4MB base64 配图）；`.gitignore` 排除 `db/dump_parts/`。
- **文档与 CI**：`docs/部署指南.md` 补充 MySQL 必须 UTC 时区；`.github/workflows/ci.yml` 就位并在 push 全绿。

---

## 已知环境依赖

- 验收测试脚本已入库（`verifier/v1/` 起，`trpc_call.py` + `test_v5_api.py` + `verify_extra.py` 等），本地起服务后可直接运行；LLM 依赖用例（B9-B11/C 组）需在「设置 → API 设置」配置真实渠道密钥。历史运行记录见 `verifier/runs/`。
- 本仓库随附全量数据库快照 `db/dump.tar.gz`（30 张表、2763 行内容数据，渠道 API key 与账号口令已脱敏），用于全新部署还原与回归基线。
