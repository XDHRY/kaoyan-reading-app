# 文档总索引（我想…）

> 项目入口：[README.md](../README.md) · [English README](../README.en.md) · [下载最新版](https://github.com/XDHRY/kaoyan-reading-app/releases/latest)
>
> 不知道从哪开始？先看 [docs/功能导览.md](功能导览.md) 的截图，再按下面的身份选一条路径。

## 我是使用者：想装上、刷题、少走弯路

| 我想… | 看这里 | 说明 |
|---|---|---|
| 下载安装到手机 / 电脑 | [README「3 分钟上手」](../README.md#3-分钟上手) | 安卓 APK、Windows EXE、自部署 Web、CLI 四条路径 |
| 从注册到复盘完整走一遍 | [使用手册.md](使用手册.md) | 账号、真题练习、五段式解析、错题 / 生词 / 作文 / 统计 |
| 先看每个功能长什么样 | [功能导览.md](功能导览.md) | 按功能顺序排列的真实界面截图 |
| 在终端刷题、批量判分 | [CLI 使用指南.md](CLI%20使用指南.md) | 云电脑、自动化回归、JSON 输出 |
| 了解错题、生词、作文怎么用 | [使用手册.md](使用手册.md) 第四~六节 | 错因六分法、熟悉度分级、接力写作 |
| 换设备时备份 / 恢复 | [使用手册.md](使用手册.md) 1.3 节 | 全量 JSON 导出与导入 |

## 我是部署者：想把它跑在自己的服务器上

| 我想… | 看这里 | 说明 |
|---|---|---|
| 一条命令部署到云服务器 | [部署指南.md](部署指南.md) 第〇节 | Ubuntu / Debian + Docker + 交互式 `.env` |
| 用 Docker Compose 部署 | [部署指南.md](部署指南.md) 第二节 | MySQL 8 + 应用一体编排、健康检查 |
| 裸机 / 本地开发部署 | [部署指南.md](部署指南.md) 第一节 | Node 20+、MySQL 8、UTC 时区 |
| 看有哪些环境变量 | [.env.example](../.env.example) | `DATABASE_URL`、`APP_SECRET`、`ADMIN_PASSWORD`、端口与 CORS |
| 还原内容快照 | [部署指南.md](部署指南.md) 第三节 | 仅内容表、追加模式、只对空库执行 |
| 备份 / 恢复自己的数据 | [部署指南.md](部署指南.md) 第七节 | 应用内导出、`scripts_export_dump.mjs` |
| 处理时区、CORS、端口问题 | [部署指南.md](部署指南.md) 第五、六节 | APK 直连、备案、常见故障 |

## 我是开发者：想读代码、改功能、跑测试

| 我想… | 看这里 | 说明 |
|---|---|---|
| 快速理解系统怎么跑 | [架构说明.md](架构说明.md) | 请求链路、数据库、五段式流水线、渠道中台、安全设计 |
| 搭环境、改表、构建 | [开发指南.md](开发指南.md) | 迁移流程、常用命令、PonyTAIL 方法论、提交与回退 |
| 跑测试、加断言 | [测试指南.md](测试指南.md) | Vitest、Python 边界套件、CLI 端到端、覆盖矩阵 |
| 查 tRPC 端点与权限 | [API 概览.md](API%20概览.md) | public / private / admin 三级守卫与 zod 边界 |
| 新建一个业务模块 | [架构说明.md](架构说明.md) + [AGENTS.md](../AGENTS.md) | 目录落位、设计红线、六步标准动作 |
| 了解分支与发布 | [BRANCHES.md](BRANCHES.md) | `main` / `release/*`、归档标签、发布流程与时间线 |
| 做安全与隐私审查 | [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md) | 数据流、密钥生命周期、仓库卫生、可复现检查 |
| 重新生成截图 | [SCREENSHOTS.md](SCREENSHOTS.md) | 清单、命名 / 尺寸规范、`npm run shots` |
| 知道现在缺什么 | [STATUS.md](STATUS.md) | 已知缺陷、技术债、下一步路线图 |
| 看版本变更 | [CHANGELOG.md](../CHANGELOG.md) | 每个版本的核心变更与验收记录 |

## 文档维护约定

- 新增文档：优先并入上表对应身份，不另起孤岛；文件名用中文或大写英文，链接中的空格写成 `%20`。
- 截图：只放在 `docs/screenshots/`，命名与生成方式见 [SCREENSHOTS.md](SCREENSHOTS.md)。
- 失效链接：提交前运行 [SCREENSHOTS.md](SCREENSHOTS.md) 末尾的链接检查命令。
- 隐私：文档与截图不得出现真实密钥、真实用户名、私人渠道地址或开发者本机绝对路径，详见 [SECURITY-PRIVACY.md](SECURITY-PRIVACY.md)。
