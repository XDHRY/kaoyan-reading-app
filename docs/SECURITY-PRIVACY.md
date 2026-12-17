# 安全与隐私说明（SECURITY-PRIVACY）

> 本文面向使用者、部署者与贡献者，说明数据流向、密钥生命周期、仓库卫生和可复现的隐私检查。
> 漏洞上报流程见 [SECURITY.md](../SECURITY.md)。

## 一、数据流

| 形态 | 运行位置 | 数据存放 | 出站请求 |
|---|---|---|---|
| **Android APK** | Capacitor WebView + 应用内 sql.js | 设备本地 SQLite（`offline.db` 副本 + 个人记录） | 仅在你配置 AI 渠道后，由设备直接请求该渠道 |
| **Windows EXE** | Electron + 本机 Node 进程 | 本机 MySQL（由桌面壳拉起或连接） | 仅在你配置 AI 渠道后请求该渠道 |
| **Web 自部署** | 你的服务器（Hono + tRPC 单进程） | 你的 MySQL / TiDB | 仅在你配置 AI 渠道后由服务器请求该渠道 |
| **CLI** | 本机 Node | 默认 `~/.kaoyan-cli/work.db`（SQLite） | 仅 LLM 类命令；可用 `--no-llm` 完全离线 |

- **判分与解析产物**：练习记录、错题、生词、作文、解析结果都写入上述数据层，不经过第三方。
- **没有内置遥测**：仓库不包含账号云同步、埋点、广告或第三方统计 SDK。
- **AI 是可选外呼**：不配置渠道时，真题、判分、错题本、生词本、统计、跟我练全部本地可用。

## 二、密钥生命周期

1. **录入**：用户在「设置 → API 节点」填写渠道名称、Base URL、API Key 与模型名。公开构建不预置任何作者密钥。
2. **校验**：服务端拒绝非 `https://` 的 Base URL、含凭据的 URL、内网 / 回环 / 链路本地地址与重定向绕过（SSRF 防护）。
3. **存储**：密钥只写入服务端数据库（Web / EXE）或设备侧应用数据库（APK，无远程服务端）；`.env` 只用于部署级密钥，且不入库。
4. **返回**：前端读取渠道信息时只得到掩码（如 `sk-****abcd`），提交后不再回传明文。
5. **使用**：调用 LLM 时由服务端 / 应用内后端解析绑定（个人覆盖 > 全站绑定 > 默认回落）并注入密钥，前端不接触明文。
6. **轮换与删除**：渠道可更新或删除；删除后绑定失效，不会继续外呼。

其他凭证：

- 用户密码只存 **scrypt 加盐哈希**；密保问题使用独立盐，支持独立找回。
- 登录态使用 session / JWT；写库与消耗算力的端点一律要求登录，`userId` 从会话取，忽略客户端传入值（防 IDOR）。
- 管理端点要求管理员角色；普通用户无法读取他人的错题、生词、作文、工单或个人渠道。

## 三、仓库卫生

以下内容**不入库**（见 `.gitignore`）：

| 类别 | 示例 |
|---|---|
| 环境变量 | `.env`、`.env.local`、`.env.*.local` |
| 本地数据库 | `*.db`、`*.sqlite`、`*.sqlite3` |
| 构建 / 发布产物 | `dist/`、`build/`、`release/` |
| Android 签名 | `android/keystore/`、`*.jks`、`*.keystore`、`*.p12` |
| 快照解压产物 | `db/dump_parts/` |
| 新的验收运行日志 | `verifier/runs/`（既有记录为历史归档） |

内容快照 `db/dump.tar.gz`：

- 只包含 **内容表**：真题解析、知识卡、方法条款、提示词、公告。
- 已剔除用户、会话、口令、错题、作文、生词、工单、渠道地址与密钥。
- 用于离线库构建与本地演示，**不是线上库的完整备份**；导出自己的数据请用应用内「导出数据」或 `scripts_export_dump.mjs`，产物不要提交。

### 历史快照清理（2026-12-18）

v5.9 初版曾提交一份 62 MB 的全量数据库快照，其中含用户、会话、渠道与个人练习记录。2026-12-18 已做两件事：

1. 当前树改为纯内容快照（见上），不含用户、会话、口令哈希、个人记录、渠道地址或密钥。
2. 重写 Git 历史并强推，使旧快照不再出现在任何分支、tag 或当前历史中。

仍可能残留的入口：GitHub 对旧 commit SHA 的缓存、已合并 PR 的只读 ref、以及外部 fork 的副本。这些不在本仓库控制范围内，需要 GitHub Support 清理缓存、fork 所有者同步删除或重开 fork。若你曾在该快照对应的实例中使用过账号或渠道密钥，建议改密并轮换密钥。

文档与截图：

- 不写真实密钥、真实用户名、私人渠道地址或开发者本机绝对路径（Windows 用户目录、盘符临时目录、Linux 用户主目录等）。
- `npm run shots` 使用 `public/offline.db` 与临时浏览器配置；`npm run shots:cli` 使用临时 `KAOYAN_CLI_HOME`，并把仓库根路径替换为 `<repo>`，不会读取开发者本地的 CLI 配置。
- 截图中的账号显示为离线库内置的 `local` 演示账号，渠道数为 0，不包含真实个人数据。

## 四、漏洞上报

- **不要**在公开 issue 中描述可利用细节。
- 按 [SECURITY.md](../SECURITY.md) 的方式私下联系维护者；可先建一个不含细节的 issue 占位。
- 维护者会在 7 天内确认，修复后发布补丁版本并在 `CHANGELOG.md` 记录。

## 五、可复现的隐私检查

在仓库根目录执行（只读检查，不会修改文件）：

```bash
# 1) 文档中是否出现真实密钥样式
git grep -nE 'sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----' \
  -- README.md README.en.md docs || echo "OK: no key patterns in docs"

# 2) 文档中是否出现内网 / 回环地址
git grep -nEi 'https?://(127\.0\.0\.1|localhost|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' \
  -- README.md README.en.md docs || echo "OK: no internal URLs in docs"

# 3) 文档与脚本中是否出现开发者本机绝对路径
git grep -nE '([A-Za-z]:[\\/](Users|temp)|[/]Users/|[/]home/[^/]+/)' \
  -- README.md README.en.md docs scripts || echo "OK: no absolute paths"

# 4) 是否有敏感文件被误跟踪
git ls-files | grep -E '(^|/)(\.env($|\.)|.*\.(db|sqlite3?|keystore|jks|p12))$' \
  || echo "OK: no sensitive files tracked"

# 5) 离线种子库的账号 / 渠道计数（应为 users=1、channels=0、bindings=0）
npm run cli -- doctor --json --ephemeral | grep -E '"(users|channels|bindings)"'
```

补充人工检查：

- 新增截图后，逐张确认没有真实 API Key、真实昵称、私人渠道名或地址。
- 新增文档后，确认所有相对链接可解析（见 [SCREENSHOTS.md](SCREENSHOTS.md) 末尾的链接检查命令）。
- 发布前确认 GitHub Release 只上传公共构建资产，签名材料与私有构建不进入仓库或 Release。
