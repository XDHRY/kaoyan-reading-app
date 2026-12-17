# 考研传统阅读助手（纸上功夫）

> 一款水墨古风的考研英语一阅读刷题应用：内置 **2010–2026 英语一真题 68 篇 · 340 题**，手机 / 电脑下载即用，**完全离线可刷**。
> **官方答案优先判分** · **SOP 六步审题答题法** · **五段式 AI 解析流水线** · 错题闭环 · 生词本 · 作文工坊

<div align="center">

[![CI](https://github.com/XDHRY/kaoyan-reading-app/actions/workflows/ci.yml/badge.svg)](https://github.com/XDHRY/kaoyan-reading-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/XDHRY/kaoyan-reading-app)](LICENSE)
[![Release](https://img.shields.io/github/v/release/XDHRY/kaoyan-reading-app)](https://github.com/XDHRY/kaoyan-reading-app/releases)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

### 📱 [下载最新版 →](https://github.com/XDHRY/kaoyan-reading-app/releases/latest)

| 平台 | 直接下载 | 体积 | 一句话说明 |
|---|---|---|---|
| 📱 安卓 | [kaoyan-5.12.6-android.apk](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.6/kaoyan-5.12.6-android.apk) | 约 5 MB | 安装即用，内置全部真题与离线库，**零服务器、零网络**，推荐首选 |
| 💻 Windows（便携） | [kaoyan-5.12.5-win.exe](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-win.exe) | 约 119 MB | 不写注册表，双击运行；需本机 MySQL 8（或指定 `KYSOP_MYSQL_BIN`） |
| 💻 Windows（安装） | [kaoyan-5.12.5-setup.exe](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-setup.exe) | 约 119 MB | 带快捷方式与卸载入口；Windows 构建仍为 v5.12.5 |
| 🧪 安卓（v5.13.0 预发布） | [kaoyan-5.13.0-debug.apk](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.13.0/kaoyan-5.13.0-debug.apk) | 约 15 MB | CI 产出的 **debug 包，未签名**；含统一线与 CLI，仅供调试 / 尝鲜，正式使用请装 v5.12.6 |

> ℹ️ **稳定推荐仍是 v5.12.6。** v5.13.0 目前是预发布（Pre-release），只有未签名 debug APK；等正式签名构建完成后才会转为最新稳定版。
>
> ⚠️ **v5.12.6 更换了 Android 签名证书，不能覆盖安装 v5.12.5。** 升级前请先在「个人中心 → 导出数据」备份，卸载旧版后再安装新 APK，安装完成后导入备份。
>
> iPhone / iPad 暂无客户端；iOS 用户可在电脑上按「自部署 Web」使用。新版本文件名会带版本号，**最新版永远在 [Releases / latest](https://github.com/XDHRY/kaoyan-reading-app/releases/latest)**。

</div>

## 你能得到什么

| 能力 | 价值 | 适合谁 |
|---|---|---|
| **离线真题库** | 2010–2026 英语一，68 篇 · 340 题；APK 内置 SQLite 离线库，断网也能刷 | 通勤、图书馆、没有稳定网络的考生 |
| **官方答案优先判分** | 有官方答案时以官方答案为准；仅在缺失时降级 AI 答案并明确标注 | 在意判分可信度、需要可核验结果的人 |
| **SOP 六步 + 五段式解析** | 学习法用「标段 → 读题 3Q → 五题同定位 → 定解题范围 → 选项对比 → 无解兜底」六步；AI 解析按「结构 → 审题 → 定位 → 解题 → 校验」五段后台执行，可暂停 / 继续 / 断点重试 | 想把做题流程练成固定章法的人 |
| **长难句原位拆解** | 点句子就地展开「主干 + 意群串联 · 考场顺读法」，不跳页、不丢阅读位置 | 读长句容易断线、需要逐句拆解的人 |
| **错题闭环** | 做错自动入册；错因六分法（定位错误 / 理解偏差 / 过度推断 / 细节忽略 / 题型误判 / 词汇障碍）+ AI 诊断 + 重练 + 标记掌握 | 总在同一类题上反复丢分的人 |
| **作文工坊** | 接力引导 / 一气呵成双模式，按批改意见逐段进化，可沉淀个人素材库 | 需要有人逐段带着写、反复改作文的人 |
| **生词本 + 联想图** | 阅读中点词即收词，释义 / 熟悉度分级 / 词汇配图；可选生成全文景象联想图与核心词汇连锁图 | 想边读边积累词汇、用图像记结构的人 |
| **AI 生题 + CLI 批量调试** | 按主题 / 难度生成模拟阅读；仓库自带 `kaoyan` CLI，可离线批量判分、跑解析、导出 JSON，适合云电脑与自动化 | 真题刷完想加练的考生；做批处理与回归的开发者 |

> AI 类功能需要自行配置 OpenAI / Anthropic 兼容渠道；**不配置也不影响真题、判分、错题本、生词本、统计、跟我练等全部本地功能**。

## 3 分钟上手

### 路径一：安卓 APK（推荐，零依赖）

1. 下载 [kaoyan-5.12.6-android.apk](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.6/kaoyan-5.12.6-android.apk)
2. 在系统弹窗中允许「从该来源安装」，完成安装
3. 首次打开点「注册」，填昵称 + 密码（本地账号，不用手机号）
4. 进入「真题藏卷」选一篇开刷；全部真题与解析离线可用

### 路径二：Windows EXE

1. 下载 [便携版](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-win.exe) 或 [安装版](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-setup.exe)
2. 确认本机已安装 MySQL 8；如需自定义路径，设置 `KYSOP_MYSQL_BIN` 指向 `mysqld.exe`
3. 双击运行，浏览器会自动打开本地服务页面
4. 注册后即可刷题；AI 功能在「设置 → API 节点」配置渠道

### 路径三：自部署 Web（前后端一体）

```bash
# 前置：Node.js ≥ 20、MySQL 8+（以 UTC 时区启动）
cp .env.example .env    # 填 DATABASE_URL、APP_ID、APP_SECRET、ADMIN_PASSWORD
npm ci
npm run build           # 前端 vite + 后端 esbuild → dist/boot.js
NODE_ENV=production node dist/boot.js
```

打开 `http://localhost:3000`。首次启动会自动建表（幂等迁移）、写入内容种子、创建管理员账号。数据库与时区细节见 [docs/部署指南.md](docs/部署指南.md)。

### 路径四：云电脑 CLI（不启动 Web、不连 MySQL）

```bash
npm ci
npm run db:offline        # 从内容快照生成 public/offline.db
npm run cli -- doctor     # 体检：68 篇 / 340 题 / 16 卡 / 64 条款
npm run cli -- passage list --year 2010
npm run cli -- practice batch --ids 1-68 --official --ephemeral
npm run cli -- stats --json
```

CLI 复用应用内的 tRPC caller 与 SQLite 离线库，判分、错题写入与 App 一致；`--json` 便于脚本断言，`--ephemeral` / `--readonly` 隔离运行。完整命令见 [docs/CLI 使用指南.md](docs/CLI%20使用指南.md)。

## 功能地图

| 首页 · 水墨长卷 | 真题藏卷 · 按年编次 | 文章精读 · 点词查词 | 跟我练 · 每一步你先来 |
|---|---|---|---|
| ![首页](docs/screenshots/02-home.png) | ![真题藏卷](docs/screenshots/03-exam-library.png) | ![文章精读](docs/screenshots/05-reading.png) | ![跟我练](docs/screenshots/06-practice.png) |

| 五段式解析 · 交卷面板 | 错题本 · 错因闭环 | 作文工坊 · 逐段进化 | 生词本 · 分级归档 |
|---|---|---|---|
| ![五段式解析](docs/screenshots/07-pipeline.png) | ![错题本](docs/screenshots/08-wrong-questions.png) | ![作文工坊](docs/screenshots/10-essay.png) | ![生词本](docs/screenshots/11-vocab.png) |

| 学习统计 · 分源看板 | 学习档案 · 交卷记录 | 逐题解析 · 五段链路 | CLI · 云电脑批处理 |
|---|---|---|---|
| ![学习统计](docs/screenshots/12-stats.png) | ![学习档案](docs/screenshots/16-history.png) | ![逐题解析](docs/screenshots/23-analysis.png) | ![CLI](docs/screenshots/24-cli.png) |

> 截图由当前 `main` 分支本地构建 + 离线库自动生成（`npm run shots` / `npm run shots:cli`），不包含真实密钥、真实用户名或私人渠道地址。截图清单与复现方法见 [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md)，完整图文导览见 [docs/功能导览.md](docs/功能导览.md)。

## 项目状态与时间线

| 项目 | 当前状态 |
|---|---|
| 当前版本 | **v5.12.6**（2026-12-17 发布；稳定推荐；Android 签名已更换，升级需先备份） |
| 最新预发布 | **v5.13.0**（2026-12-18 发布；统一线 + 隐私加固；仅 debug 未签名 APK） |
| 主线 | `main`，已并入视觉线、离线 / CLI / 安全线（统一线） |
| CI | Node 22 静态门禁、Vitest、离线库、CLI 端到端、Chromium 冒烟、Android Debug APK |
| 下一版本 | **v5.13.0 正式构建**（签名 APK 完成后转正） |
| 分支与发布 | [docs/BRANCHES.md](docs/BRANCHES.md) |
| 版本历史 | [CHANGELOG.md](CHANGELOG.md) |
| 已知限制与路线图 | [docs/STATUS.md](docs/STATUS.md) |

| 时间 | 里程碑 |
|---|---|
| 2026-08-05 | v5.9：解题提速、拆句提质、API 设置可视化 |
| 2026-08-08 | v5.10 / v5.11：GitHub 交付、时区与构建修复、SSRF 加固、边界测试 137 项 |
| 2026-12-17 | v5.12.6：安全加固（渠道 URL SSRF 边界、官方答案判分锁定）、Android 签名变更 |
| 2026-12-12 | 统一线并入 `main`：水墨视觉重构 + 离线 APK + CLI + 安全成果 |
| 2026-12-18 | v5.13.0 预发布：CLI 覆盖 137 个端点、隐私脱敏快照、文档与截图重建（debug APK） |
| 计划中 | v5.13.0 正式版：签名 APK / Windows 包与发布后回归 |

## 隐私与安全

- **离线优先**：APK 把真题、解析与个人练习数据放在本机 SQLite；自部署 Web 的数据只进你自己的 MySQL。仓库不内置账号云同步、遥测或第三方统计。
- **密钥只存服务端**：渠道 API Key 仅存数据库 / 环境变量，前端只显示掩码；公开构建不包含任何作者密钥；密码只存 scrypt 加盐哈希。
- **仓库不含用户数据**：`db/dump.tar.gz` 只保留真题解析、知识卡、方法条款、提示词、公告等内容表，已剔除用户、会话、错题、作文、生词与渠道记录；`.env`、本地数据库、Android keystore 均不入库。
- **渠道 URL 防护**：Base URL 强制 `https://`，拒绝凭据 URL、内网 / 回环 / 链路本地地址与重定向绕过（SSRF 边界测试覆盖多种变体）。
- **漏洞上报**：请勿公开提交漏洞细节，按 [SECURITY.md](SECURITY.md) 的方式私下联系维护者。
- **完整说明与可复现检查命令**：[docs/SECURITY-PRIVACY.md](docs/SECURITY-PRIVACY.md)。

## 参与开发

### 目录结构

```
contracts/          前后端共享契约：constants（题型 / 错因六分法）、types、errors
db/                 schema.ts（全部表）→ drizzle-kit generate → migrations/（启动时幂等应用）
api/                后端（Hono + tRPC）
  router.ts         总路由：每个业务域一个 *Router.ts，新增模块在此注册
  middleware.ts     publicQuery / privateQuery / adminQuery 三级守卫
  lib/              自举迁移、限流、认证、流水线执行器等横切能力
  llm/client.ts     渠道中台：按绑定选模型，密钥只在服务端
src/                前端
  pages/            一页一文件，App.tsx 注册路由
  components/ink/   水墨设计系统（BrushTitle / PaperCard / InkDivider / Seal）
  components/analysis/  五段式解析、结构图、差异分析、RetroCard
cli/                精简 CLI（复用离线 caller + SQLite）
scripts/            离线库构建、截图、CLI 测试与覆盖率门禁
verifier/           验收标准与运行记录（追加式，不覆盖）
docs/               使用、部署、架构、测试、分支、安全与截图文档
```

### 常用命令

```bash
npm run check        # tsc -b 类型检查
npm run lint         # eslint
npm test             # Vitest 单元测试
npm run build        # 前端 vite + 后端 esbuild → dist/boot.js
npm run db:offline   # 内容快照 → public/offline.db
npm run cli:test     # CLI 端点覆盖 137/137 + 端到端断言
npm run shots        # 重新生成 docs/screenshots/ 页面截图
npm run shots:cli    # 重新生成 CLI 截图
```

### 文档索引

| 文档 | 面向 | 内容 |
|---|---|---|
| [docs/README.md](docs/README.md) | 所有人 | 按「我想…」组织的文档总索引 |
| [docs/使用手册.md](docs/使用手册.md) | 使用者 | 注册 → 刷题 → 五段式解析 → 错题 / 生词 / 作文 / 统计 |
| [docs/功能导览.md](docs/功能导览.md) | 所有人 | 每个功能的顺序截图与图文导览 |
| [docs/CLI 使用指南.md](docs/CLI%20使用指南.md) | 开发者 / 自动化 | CLI 全命令表、LLM 配置、批量处理 |
| [docs/部署指南.md](docs/部署指南.md) | 部署者 | 云服务器、Docker、裸机、环境变量、备份还原 |
| [docs/架构说明.md](docs/架构说明.md) | 开发者 | 请求链路、数据库、五段式流水线、渠道中台、安全 |
| [docs/测试指南.md](docs/测试指南.md) | 开发者 | 套件清单、运行方式、覆盖矩阵、新增断言规范 |
| [docs/BRANCHES.md](docs/BRANCHES.md) | 贡献者 / 维护者 | 分支模型、发布流程、归档标签与时间线 |
| [docs/SECURITY-PRIVACY.md](docs/SECURITY-PRIVACY.md) | 所有人 | 数据流、密钥生命周期、仓库卫生、隐私检查 |
| [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) | 贡献者 | 截图清单、命名与尺寸规范、重新生成方法 |
| [docs/API 概览.md](docs/API%20概览.md) | 集成者 | tRPC 端点、权限等级与 zod 边界 |
| [AGENTS.md](AGENTS.md) | AI / 新人 | 项目约定、设计红线与编码方法论 |

## 数据与版权声明

- **真题语料**：本仓库内置的真题与题库数据**仅供个人学习研究使用**，禁止任何形式的商业使用与再分发；真题版权归原始版权方所有。
- **内容快照**（`db/dump.tar.gz`）：仅含脱敏后的内容数据（真题解析 / 知识卡 / 条款 / 提示词 / 公告），**不含用户、会话、口令或渠道密钥**。
- **渠道密钥**：API 密钥不会随代码、镜像或标准 APK 发布；部署后请在「设置 → API 节点」自行配置。
- 仓库代码以 [LICENSE](LICENSE)（MIT）授权；**数据与语料不随代码许可分发**，用途以上述条款为准。
