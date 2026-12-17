# 考研传统阅读助手（纸上功夫）

> 一款水墨古风的考研英语阅读刷题应用：**内置 2010–2026 英语一历年真题（68 篇 · 340 题），手机 / 电脑下载即用，离线可刷**。
> 官方答案优先判分 · 五段式解析流水线 · 错题闭环 · 生词本 · AI 解析与生题（可选配置）

<div align="center">

[![CI](https://github.com/XDHRY/kaoyan-reading-app/actions/workflows/ci.yml/badge.svg)](https://github.com/XDHRY/kaoyan-reading-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/XDHRY/kaoyan-reading-app)](LICENSE)
[![Release](https://img.shields.io/github/v/release/XDHRY/kaoyan-reading-app)](https://github.com/XDHRY/kaoyan-reading-app/releases)
[![Languages](https://img.shields.io/github/languages/top/XDHRY/kaoyan-reading-app)](package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

### 📱 [点此下载最新版 →](https://github.com/XDHRY/kaoyan-reading-app/releases/latest)

| 平台 | 直接下载 | 体积 | 一句话说明 |
|---|---|---|---|
| 📱 安卓 | [kaoyan-5.12.6-android.apk](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.6/kaoyan-5.12.6-android.apk) | 约 5 MB | 安装即用，**内置全部真题、完全离线**，零依赖，推荐首选 |
| 💻 Windows | [kaoyan-5.12.5-win.exe](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-win.exe) | 约 119 MB | 便携版；**Windows 版仍为 v5.12.5**（本次仅更新 Android） |
| 💻 Windows | [kaoyan-5.12.5-setup.exe](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-setup.exe) | 约 119 MB | 安装版；**Windows 版仍为 v5.12.5**（本次仅更新 Android） |

> 📱 **iPhone / iPad 暂无客户端**——iOS 用户可在电脑上按下方「方式一」自部署 Web 版使用。

> ⚠️ **v5.12.6 更换了 Android 签名证书，不能覆盖安装 v5.12.5。** 升级前请先在「个人中心 → 导出数据」备份，卸载旧版后再安装新 APK；新版安装后可在设置中导入备份。
>
> 新版本文件名会带新版本号；**最新版永远在 [Releases / latest](https://github.com/XDHRY/kaoyan-reading-app/releases/latest)**。

</div>

## 界面预览

| 启动页 · 水墨古风 | 真题精读 · 长难句 | 跟我练 · 逐题引导 | 错题本 · 错因六分法 |
|---|---|---|---|
| ![启动页](docs/screenshots/02-home.png) | ![真题精读](docs/screenshots/05-reading.png) | ![跟我练](docs/screenshots/06-practice.png) | ![错题本](docs/screenshots/08-wrong-questions.png) |

| 作文工坊 · 逐段进化 | 生词本 · 分级记忆 | 统计 · 正确率走势 | AI 生题 · 定制卷 |
|---|---|---|---|
| ![作文工坊](docs/screenshots/10-essay.png) | ![生词本](docs/screenshots/11-vocab.png) | ![统计](docs/screenshots/12-stats.png) | ![AI 生题](docs/screenshots/13-ai-proposition.png) |

| 长难句拆解 · 原位展开 | 五段式解析 · 逐题链路 | 学习档案 · 交卷记录 | 管理台 · 站长视角 |
|---|---|---|---|
| ![长难句拆解](docs/screenshots/22-sentence.png) | ![五段式解析](docs/screenshots/23-analysis.png) | ![学习档案](docs/screenshots/16-history.png) | ![管理台](docs/screenshots/19-admin.png) |

> 截图来自 Android 模拟器实测（v5.12.5，界面与 v5.12.6 一致）。**每个功能的完整顺序截图见 [docs/功能导览.md](docs/功能导览.md)**。

## 新手 3 步上手

1. **下载安装**：上表选一个——手机选 APK；电脑选 EXE 任一（便携版不写注册表，安装版带快捷方式）
2. **注册开刷**：首次打开点「注册」，填昵称 + 密码即可（**本地账号，不用手机号**；密保问题用于找回密码，请记牢）→ 进「真题库」选一篇开刷，内置真题与解析**无需联网**
3. **（可选）接 AI**：想用 AI 解析 / AI 出题 / 作文批改 / 生词配图，在「设置 → API 节点」添加自己的 API 渠道，再到「智能体模型绑定」分配角色（任何 OpenAI / Anthropic 兼容协议或中转站均可）。**不配置也不影响真题、错题本、生词本、统计、跟我练等全部本地功能**

> 💛 这个项目完全免费。如果它帮到了你，欢迎回来点个 **⭐ Star**，让更多考研人看到它。

## 它能帮你做什么

| 模块 | 说明 |
|------|------|
| 真题练习 | 内置 2010–2026 英语一真题（68 篇 · 340 题）逐篇作答，官方答案优先判分（无官方答案时 AI 降级并标注） |
| 五段式解析流水线 | 结构 → 审题 → 定位 → 解题 → 复核，全程可暂停/继续/停止/断点重试，25 分钟总时限 + 僵尸任务自动识别；界面上的「六步」指做题方法（SOP），不是解析阶段 |
| 长难句拆解 | 点击句子原位展开「主干 + 意群串联·考场顺读法」拆解面板，不丢阅读位置 |
| 跟我练 | 逐题参与式解题（先定位、再解题、逐题对答案） |
| 错题本 | 错因六分法 + AI 诊断洞察 + 练习建议 + 重练/标记掌握 |
| 生词本 | 阅读点选加词、释义、熟悉度分级、词汇配图 |
| 联想图 | 可选生成全文景象联想图 / 核心词汇连锁图（与判分解耦） |
| AI 生题 | 按主题/难度生成模拟阅读，历史留存，可编辑复盘定制卷 |
| 作文工坊 | 接力引导 / 一气呵成双模式 + 按批改意见逐段进化 + 个人素材库 |
| 统计 | 练习量/正确率/近 7 天/题型分布，真题与 AI 生题分源统计 |
| 数据出口 | 一键导出全量 JSON 备份，可导入恢复 |
| 沉浸/深色 | `⛶` 沉浸模式快捷键、深色模式一键切换 |
| 工单反馈 | 全站反馈印（截图 + 附带前端报错）→ 工单全流程 → 公告中心 |
| 管理台 | 用户管理、全站渠道、全局设置、SOP 条款、工单回复、公告发布 |
| 渠道中台 | 多渠道多模型绑定（个人覆盖 > 全站绑定 > 默认回落）、路由地图透查、连通自检 |

完整操作说明见 [docs/使用手册.md](docs/使用手册.md)，功能截图见 [docs/功能导览.md](docs/功能导览.md)。

## 命令行版（CLI）：适合云电脑批量调试

不想启动 Web 服务、不想连 MySQL？仓库内置一个**精简 CLI**：直接复用应用内的 tRPC caller 与 SQLite 离线库，在终端完成刷题、判分、统计、解析流水线、错题/生词/作文与 LLM 渠道调试。**判分与写入规则和 App 完全一致。**

```bash
npm ci
npm run db:offline        # 生成 public/offline.db（仓库不存二进制）
npm run cli -- doctor     # 体检：离线库 68 篇 / 340 题 / 16 卡 / 64 条款

npm run cli -- passage list --year 2010
npm run cli -- passage show 1 --with-answers
npm run cli -- practice grade 1 --answers 1=B,2=A,3=D,4=A,5=B
npm run cli -- practice batch --ids 1-68 --official --ephemeral
npm run cli -- pipeline batch --ids 1-20 --no-llm --timeout 120
npm run cli -- generate list
npm run cli -- ticket list
npm run cli -- stats
npm run cli -- pipeline run 1 --json --timeout 90
npm run cli -- wrong list --unmastered
npm run cli -- insight problems --limit 5
npm run cli -- agent analyses 1 --kind exam
npm run cli -- channel bindings
npm run cli -- user list
npm run cli -- export backup --out ./backup.json
```

![kaoyan CLI 实拍](docs/screenshots/24-cli.png)

- **全部输出可 JSON 化**：`--json` 下 stdout 只含 JSON（告警/错误走 stderr），方便 `jq` 与脚本断言。
- **数据隔离**：默认工作库 `~/.kaoyan-cli/work.db`；`--ephemeral` 退出即丢，`--readonly` 不回写，适合大规模并发试验。
- **端点全覆盖**：`npm run cli:coverage` 校验 CLI 已接入全部 **137/137** 个 tRPC procedure（缺失即失败）。
- **CI 已接入**：`npm run cli:test` 先跑覆盖率自检，再覆盖 27 组端到端断言（体检、判分、批量判分/批量流水线、工单闭环、错题闭环、备份、agent 解析历史、insight 感悟/习题、渠道绑定、`--ephemeral` 隔离等）；`npm run cli:test:llm` 再用本地 mock 模型跑 5 组 LLM 路径（命题、差异分析、作文草稿、复盘定制卷）。
- **完整命令表、LLM 配置与批处理示例**：[docs/CLI 使用指南.md](docs/CLI 使用指南.md)。

## 常见问题 FAQ

**Q：AI 功能提示未配置渠道？**
AI 解析 / AI 出题 / 作文批改需要一个大模型 API 渠道：「设置 → API 节点 → 添加渠道」，填名称、Base URL、API Key、模型名即可，任何 OpenAI / Anthropic 兼容协议（含各类中转站）都支持。**不配置 AI 也不影响刷题**——真题、判分、错题本、生词本、统计、跟我练全部本地可用。

**Q：安卓安装时提示「未知来源应用」？**
本应用未上架应用商店，属于个人开发者的常规现象：在系统弹窗里允许「从该来源安装」即可。APK 内置数据库与全部真题，安装后离线可用。

**Q：Windows 版双击后提示找不到 MySQL / 启动失败？**
桌面版需要本机已安装 MySQL 8（或设置 `KYSOP_MYSQL_BIN` 指向 mysqld.exe）。如果不想装数据库，推荐用**安卓 APK 版**（零依赖）或按下方「方式一」自行部署 Web 版。

**Q：换手机 / 重装电脑，练习记录会丢吗？**
不会。应用内置「一键导出全量 JSON 备份」，换设备前导出、装好后导入即可恢复。

**Q：我是英语二考生，能用吗？**
内置真题库为**英语一**（2010–2026，68 篇 · 340 题）。英语二的同学可以正常安装使用全部功能，用「AI 生题」按同样题型生成英语二风格的模拟阅读来练。

**Q：旧版本怎么升级？**
直接下载新版覆盖安装即可。稳妥起见，升级前先在「个人中心 → 导出数据」做一次全量备份。

**Q：收费吗？数据安全吗？**
应用免费开源（MIT）。AI 功能消耗的是你自己填入渠道的 API 额度，与作者无关；渠道密钥只存在你自己的设备/服务器里。真题语料仅供个人学习使用，见文末版权声明。

## 三种使用方式（详细说明）

本项目**一份核心代码，三种交付形态**。三端共享全部功能（真题 / 五段式解析 / 错题 / 生词 / 作文 / AI 出题 / 统计），区别只在**运行环境**与**数据存储**：

| 形态 | 适合谁 | 数据存储 | 怎么启动 |
|---|---|---|---|
| **Web 服务** | 开发者 / 自建服务器 | 外部 MySQL（或 TiDB） | `npm run build && node dist/boot.js` |
| **Windows 桌面版（EXE）** | 普通电脑用户 | 内置 MySQL（自动拉起，零配置） | 下载 EXE 双击即用 |
| **Android 离线版（APK）** | 手机用户 | 内置 SQLite 离线库（免服务器） | 安装 APK 即用 |

> **AI 功能说明**：三端都支持 AI（解析 / 作文 / 出题 / 配图），需要配置 API 渠道。公共版在「设置 → API 节点」自行填写；私有版已内置作者渠道（仅本地分发）。

### 方式一：Web 服务（前后端一体，适合自部署）

```bash
# 前置：Node.js ≥ 20、MySQL 8+（须 UTC 时区启动）
cp .env.example .env   # 填 DATABASE_URL、APP_ID、APP_SECRET、ADMIN_PASSWORD
npm ci
npm run build          # 前端 vite build + 后端 esbuild → dist/boot.js
NODE_ENV=production node dist/boot.js   # 单进程：静态站点 + tRPC + 自举迁移
```

打开 `http://localhost:3000` 即用。首次启动自动：建表（幂等迁移）→ 种子数据（SOP 条款/真题语料）→ 管理员账号（`ADMIN_PASSWORD` 可覆盖，否则打印随机密码）。

> 数据库与时区细节见 [docs/部署指南.md](docs/部署指南.md)。

### 方式二：Windows 桌面版（EXE）

从 [Releases](https://github.com/XDHRY/kaoyan-reading-app/releases) 下载 `kaoyan-5.12.5-win.exe`（便携版）或 `kaoyan-5.12.5-setup.exe`（安装版）：

1. 双击运行——首次启动会自动拉起**内置 MySQL**（需本机已装 MySQL 8，或设置 `KYSOP_MYSQL_BIN` 指向 mysqld.exe）
2. 浏览器自动打开本地服务页面，功能与 Web 版一致
3. AI 功能在「设置 → API 节点」配置渠道，再到「智能体模型绑定」分配角色（公共版需自填）

> 桌面版打包细节见 [docs/开发指南.md](docs/开发指南.md)。

### 方式三：Android 离线版（APK）

从 [Releases](https://github.com/XDHRY/kaoyan-reading-app/releases) 下载 `kaoyan-5.12.6-android.apk` 安装到手机：

1. 安装即用，**无需服务器、无需网络**（内置 SQLite 离线库与全部真题）
2. 全部本地功能可用；AI 功能需联网并在「设置 → API 节点」配置渠道（公共版自填）
3. 完整功能界面见 [docs/功能导览.md](docs/功能导览.md)（APK 实测截图）

---

## 交付物与隐私（重要）

本项目提供**公共版**与**私有版**两种交付物，二者在密钥处理上严格分离：

| 交付物 | 是否内置密钥 | 使用方式 |
|---|---|---|
| 公共版 APK / EXE | **不含任何密钥** | 任何人可下载使用；AI 功能需在应用内「模型管理」自行填写 API 渠道（名称 / Base URL / Key / 模型） |
| 私有版 APK / EXE | 内置作者渠道密钥 | 仅通过本地/私密渠道直接交付，**绝不上传 GitHub** |

**隐私红线**：GitHub Releases 只发布公共版；任何包含真实 API 密钥的构建产物（私有版）都不会出现在公开仓库或 Release 中。公共版无密钥也可使用全部本地功能（真题 / 错题 / 生词 / 统计 / 跟我练），仅 AI 生成类功能需先配置渠道。

## 版本：v5.12.6

- 版本历史见 [CHANGELOG.md](CHANGELOG.md)
- 技术栈：React 19 + Vite + Tailwind（前端）· Hono + tRPC 11 + Drizzle ORM + MySQL/TiDB（后端）
- 交付形态：Web 全栈服务 · Android 离线 APK · Windows 桌面版（Electron）

---

# 以下内容面向开发者

## 文档索引

| 文档 | 面向 | 内容 |
|------|------|------|
| [docs/使用手册.md](docs/使用手册.md) | 使用者 | 注册登录 → 真题练习 → 五段式解析 → 错题/生词/AI 生题/作文/统计 → 设置与常见问题 |
| [docs/功能导览.md](docs/功能导览.md) | 所有人 | **每个功能的顺序截图**（APK 实测，图文版上手导览） |
| [docs/CLI 使用指南.md](docs/CLI 使用指南.md) | 开发者 / 自动化 | **精简 CLI 全命令表**、LLM 配置、云电脑批处理与 CI 用法 |
| [docs/API 概览.md](docs/API 概览.md) | 开发者/集成 | 全部 tRPC 端点（公开 17 / 私有 105 / 管理 15，共 137）+ zod 边界表 + 越权与隔离 |
| [docs/架构说明.md](docs/架构说明.md) | 开发者 | 请求链路/数据库/流水线/渠道中台/安全设计 |
| [docs/开发指南.md](docs/开发指南.md) | 开发者 | 环境搭建、构建迁移、编码方法论（PonyTAIL）、提交规范、版本回退 |
| [docs/测试指南.md](docs/测试指南.md) | 开发者 | 套件清单、运行命令、覆盖矩阵、新增断言规范、限流踩坑 |
| [docs/部署指南.md](docs/部署指南.md) | 运维 | 生产部署（Docker/进程/时区/环境变量） |
| [docs/STATUS.md](docs/STATUS.md) | 开发者 | **项目现状、已知缺陷与下一步路线图（先看这个）** |
| [AGENTS.md](AGENTS.md) | AI/新人 | 项目约定速查（红线/目录/方法论） |
| [CHANGELOG.md](CHANGELOG.md) | 所有人 | 版本历史（每版对应 `verifier/runs/` 验收记录） |

## 项目结构（扩充时按此落位）

```
contracts/          前后端共享契约：constants(题型/错因六分法)、types、errors
db/                 schema.ts（全部表定义）→ drizzle-kit generate → migrations/（幂等应用）
api/                后端（Hono + tRPC）
  router.ts         总路由：每个业务域一个 *Router.ts，新增模块在此注册一行
  middleware.ts     publicQuery / privateQuery / adminQuery 三级守卫
  context.ts        请求上下文（session → user）
  lib/              横切能力：bootstrap(自举迁移+种子)、rate(限流)、auth、http、pipelineRunner
  llm/client.ts     渠道中台：按绑定选模型，密钥只在服务端（DB/env）
src/                前端
  pages/            一页一文件，App.tsx 注册路由
  components/ink/   设计系统：decor(BrushTitle/PaperCard/InkDivider)、Seal——新页面只能用这套
  components/       布局与功能件（FeedbackFab 全站反馈印、ProfileGate、OnboardingTour…）
  components/analysis/  解析视图族（五段式解析/结构图/差异分析/RetroCard）
  hooks/            useUser/useToast/useSound/useShortcuts…
  lib/              errorLog(全局错误捕获→工单随单)、safeStorage、analysisTypes
public/art|sounds  AI 生成的水墨素材与音效
verifier/           验收标准（v1…vN/CRITERIA.md）+ 运行记录（runs/），追加式，不覆盖
docs/               本文档体系
```

## 加一个新模块的标准动作（六步）

1. `db/schema.ts` 加表 → `npx drizzle-kit generate --name xxx`（启动时幂等应用，老部署自愈）
2. `api/xxxRouter.ts` 用三级守卫写接口，`router.ts` 注册一行；共享横切能力放 `api/lib/`
3. `src/pages/XxxPage.tsx` 用 `components/ink` 设计系统搭页，`App.tsx` + `Layout.tsx` 接路由/导航
4. 契约（枚举/常量）放 `contracts/`，前后端同源，禁止各自硬编码
5. 测试套件追加断言（见 [docs/测试指南.md](docs/测试指南.md)），全绿后才算完成
6. `verifier/vN/CRITERIA.md` 写验收标准，`runs/` 记录本轮结果

## 设计红线（历任迭代的共识）

- **只加不改**：新功能复用既有载体（如定制卷复用 generatedSets），不动既有判分路径
- 判分唯一基准是官方答案（`officialOf`），AI 答案仅降级参考
- 密钥只存服务端（DB/env），前端只见掩码；密码只存 scrypt 加盐哈希；渠道 baseUrl 强制 https 且禁内网（防 SSRF，22 变体实测）
- 认证三级守卫：写库/算力一律 private，userId 从 session 取（防 IDOR）
- 真题语料仅供个人学习，不做公开分发；`.env` 永不打包
- 任务生命周期：僵尸清扫 + 心跳 + 25 分钟总时限 + 断点续跑
- 古风契约：7 个 CSS 变量、rounded-[2px]、无图标库、Seal/BrushTitle/meta-label 微文案
- **编码方法论**：PonyTAIL 懒惰阶梯（YAGNI → 复用 → 标准库 → 最小代码），详见 [docs/开发指南.md](docs/开发指南.md)

## 测试

套件脚本已入库（`verifier/v1/`），对本地 3000 端口服务直接运行；边界套件不触发真实 LLM，可随时全量跑：

```bash
cd verifier/v1
PYTHONUTF8=1 PYTHONIOENCODING=utf-8 python test_v5_api.py       # 核心 API 回归 76 项
PYTHONUTF8=1 PYTHONIOENCODING=utf-8 python test_boundary_v6.py  # 边界冲刺 137 项（认证矩阵/zod/SSRF/并发/隔离）
PYTHONUTF8=1 PYTHONIOENCODING=utf-8 python verify_extra.py      # 补充验收 40 项
```

门禁：`npm run check`（tsc）+ `npm run lint`（eslint）+ `npm run build` 三绿。LLM 依赖用例需先配置真实渠道密钥；前端冒烟（`smoke_v5.py`）需 Playwright。完整说明见 [docs/测试指南.md](docs/测试指南.md)，历史验收记录见 `verifier/runs/`。

## 内容快照（脱敏）

`db/dump.tar.gz` 是随仓库提供的内容快照：只保留真题解析、知识卡、方法条款、提示词、公告等内容表，**已剔除用户、会话、错题、作文、生词等一切个人数据，也不含任何渠道地址或密钥**（约 0.6 MB）。它用于离线库构建与本地演示，不能当作线上库的完整备份。

```bash
cp .env.example .env           # 填好 DATABASE_URL（空库）
npm ci && npm run build
NODE_ENV=production node dist/boot.js   # 首次启动自动建表（迁移幂等，起服务后 Ctrl+C 亦可）
tar -xzf db/dump.tar.gz                 # 解出 db/dump_parts/ 分片
node scripts_restore_dump.mjs           # 导入内容数据（追加模式，只对空库执行）
```

如需备份自己的部署，请使用应用内「个人中心 → 导出数据」或 `node scripts_export_dump.mjs`，产物**不要提交到仓库**。

## 版本与回退

- 版本历史：CHANGELOG.md；每个版本对应 `verifier/runs/` 验收记录。
- 回退：`git checkout v5.10.0`（或任意 commit SHA），详见 [docs/开发指南.md](docs/开发指南.md) 第六节。

## 数据与版权声明

- **真题语料**：本仓库内置的真题与题库数据**仅供个人学习研究使用**，禁止任何形式的商业使用与再分发；真题版权归原始版权方所有。
- **内容快照**（`db/dump.tar.gz`）：仅含脱敏后的内容数据（真题解析/知识卡/条款/提示词），**不含用户、会话、口令或渠道密钥**。
- **渠道密钥**：API 密钥不会随代码、镜像或标准版 APK 发布；部署后请在「设置 → API 节点」自行配置。
- 仓库代码以 [LICENSE](LICENSE)（MIT）授权；**数据与语料不随代码许可分发**，用途以上述条款为准。
