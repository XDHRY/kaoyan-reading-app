# 精简 CLI 使用指南（kaoyan）

> 面向**开发者 / 云电脑批处理 / 自动化回归**：不启动 Web 服务、不连 MySQL，直接复用应用内的 tRPC caller 与 SQLite 离线库，在终端完成刷题、判分、统计、解析流水线、错题、生词、作文与 LLM 渠道调试。
>
> 一句话：**同一套业务代码，换一个入口。** CLI 的判分、解析、错题写入与 App 完全一致（官方答案优先、错题自动入册）。

![kaoyan CLI 实拍：帮助、体检与批量判分](screenshots/24-cli.png)

---

## 1. 它能做什么

| 能力 | CLI 命令 | 是否依赖 LLM |
|---|---|---|
| 环境 / 离线库 / 渠道体检 | `doctor` | 可选（`--check-llm`） |
| 离线库统计与契约校验 | `db stats` / `db verify` | 否 |
| 真题列表 / 详情 / 全文搜索 | `passage list` / `show` / `search` | 否 |
| 交卷判分、写练习记录、错题入册 | `practice grade` | 否 |
| 批量判分（按官方答案或答案文件） | `practice batch` | 否 |
| 官方答案揭示 / AI-官方差异分析 | `practice reveal` / `practice diff` | `diff` 需要 |
| 练习历史 | `practice history` | 否 |
| 学习统计（正确率 / 题型 / 年份） | `stats` | 否 |
| 五段式解析流水线（结构→审题→定位→解题→复核） | `pipeline run` / `pipeline batch` | 有缓存可离线；未缓存需 LLM |
| 跟我练（逐题参照 / 记录） | `interactive status` / `step` / `finish` | 否（参照来自已有解析） |
| 错题本（列表 / 重练 / 掌握 / 删除） | `wrong list` / `retry` / `unmaster` / `remove` | 否 |
| 错因统计 / 备考建议 / 艾宾浩斯复习 | `insight ...` | `recommend` / `analyze` 需要 |
| 批量诊断 / 手动诊断书 / 针对性习题 | `insight batch` / `save-analysis` / `problems` | `batch` 需要 |
| 感悟笔记（列表 / 保存 / 删除 / 缓存建议） | `insight list` / `save` / `remove` / `recommendation` | 否 |
| 解析 Agent（结构 / 审题 / 定位 / 解题 / 历史 / 记录） | `agent ...` | 结构/审题/定位/解题需要 |
| 生词本（列表 / 查词 / 熟悉度 / 配图） | `vocab ...` | `lookup` / `image` 需要 |
| 作文（列表 / 详情 / 保存 / 批改） | `essay ...` | `review` 需要 |
| 作文草稿全流程（提纲 → 逐段 → 收稿） | `essay draft-*` | `draft-start` / `draft-write*` 需要 |
| 管理台（总览 / 用户 / 设置 / 工单 / 公告） | `admin ...` | 否 |
| AI 出题（命题 / 题集 / 判分） | `generate ...` | `create` 需要 |
| 工单与公告（提交 / 追问 / 关闭 / 公告榜） | `ticket ...` | 否 |
| LLM 渠道（列表 / 连通 / 模型 / 增删改） | `channel ...` | `test` / `models` 需要 |
| 角色绑定（列表 / 绑定 / 解绑 / 批量 / 路由 / 自检） | `channel bindings` / `bind` / `unbind` / `set-bindings` / `resolve` / `self-check` | `self-check` 需要 |
| 提示词资产（列表 / 查看 / 保存版本） | `prompt ...` | 否 |
| 复盘定制卷（按错题 + 诊断生成仿真卷） | `retro ...` | `create` 需要 |
| 账号（注册 / 登录 / 找回 / 改密 / 资料 / 导出 / 注销） | `auth ...` | 否 |
| 个人偏好（键值） | `pref get` / `pref set` | 否 |
| 方法论知识卡 / SOP 条款 / 长难句拆解 / 联想图 | `knowledge` / `method` | `parse-sentence` / `assoc-image` 需要 |
| 用户列表（公开） | `user list` | 否 |
| 全量备份 / 导入 | `export backup` / `import` | 否 |
| 任意 tRPC 端点直调 | `call <router.proc>` | 视端点而定 |
| LLM 渠道配置 / 连通 / 模型列表 / 路由 | `llm setup` / `test` / `models` / `route` | 需要 |

**端点覆盖**：CLI 现已覆盖后端全部 **137/137** 个 tRPC procedure（`npm run cli:coverage` 自检，缺失数必须为 0）。不覆盖的只剩需要浏览器交互的完整界面（图表、拖拽、图片预览、作文逐段可视化编辑、管理台可视操作）；CLI 用 `--user` 模拟身份，用 `admin` 管理用户，其余端点也可通过 `call <router.proc>` 直调。

---

## 2. 安装与构建

前置：**Node.js ≥ 20**（推荐 22，仓库带 `.nvmrc`）、npm ≥ 10。

```bash
git clone https://github.com/XDHRY/kaoyan-reading-app.git
cd kaoyan-reading-app
npm ci

# 生成离线种子库 public/offline.db（仓库不含该二进制；CI 也走这一步）
npm run db:offline

# 打包 CLI → dist/cli.mjs
npm run cli:build
```

> 截图可复现：`npm run shots:cli` 会把真实的 `--help`、`doctor`、`practice batch` 输出渲染为 `docs/screenshots/24-cli.png`（需要本机 Chrome/Chromium）。

三种运行方式，任选其一：

```bash
npm run cli -- doctor          # 推荐，自动按需重建 bundle
node dist/cli.mjs doctor       # 直接跑已构建产物
npx kaoyan doctor              # 安装为依赖后使用 bin
```

> `npm run cli` 会调用 `scripts/kaoyan-cli.mjs`，首次运行或源码更新后自动重建 `dist/cli.mjs`。

---

## 3. 全局参数

| 参数 | 作用 |
|---|---|
| `--json` | 机器可读输出（stdout 只含 JSON，告警/错误走 stderr） |
| `--quiet` | 精简人类输出 |
| `--no-color` | 关闭颜色（也识别 `NO_COLOR`） |
| `--db <path>` | 工作库路径（默认 `~/.kaoyan-cli/work.db`） |
| `--seed <path>` | 种子离线库（默认 `public/offline.db`） |
| `--reset` | 用种子库重置工作库后运行 |
| `--ephemeral` | 只在内存改，退出即丢（批量试验首选） |
| `--readonly` | 只读，不回写工作库 |
| `--user <id\|name>` | 模拟登录用户（默认 `1` / `local`） |
| `--config <path>` | CLI 配置文件（默认 `~/.kaoyan-cli/config.json`） |
| `--llm-base` / `--llm-key` / `--llm-model` / `--llm-image-model` / `--llm-protocol` | 临时覆盖 LLM 渠道 |
| `--no-llm` | 不注入任何 LLM 渠道（纯离线调试） |

**数据隔离**：首次运行会把种子库复制到 `~/.kaoyan-cli/work.db`，之后所有写入只落在工作库；`--ephemeral` 与 `--readonly` 不会回写，适合 CI 与大规模并发试验。

---

## 4. 五分钟上手

```bash
# 1) 体检：离线库数量、SQLite 完整性、用户/渠道
npm run cli -- doctor

# 2) 看真题列表（68 篇）
npm run cli -- passage list --year 2010

# 3) 看一篇（题干 + 选项 + 官方答案）
npm run cli -- passage show 1 --with-answers

# 4) 交卷判分（2010 Text1 官方答案：B A D A B）
npm run cli -- practice grade 1 --answers 1=B,2=A,3=D,4=A,5=B

# 5) 看统计与错题
npm run cli -- stats
npm run cli -- wrong list --unmastered

# 6) 跑一次解析流水线（离线库自带缓存时不需要 LLM）
npm run cli -- pipeline run 1 --json --timeout 90
```

`practice grade` 会真实写入练习记录并把错题自动收进错题本；想试完就丢，加 `--ephemeral`。

---

## 5. 命令速查

### 5.1 体检与数据库

```bash
npm run cli -- doctor --json
npm run cli -- doctor --check-llm            # 额外测 LLM 连通
npm run cli -- db stats
npm run cli -- db verify                     # 68 篇 / 340 题 / 16 卡 / 64 条款 + 每题 5 题 + 官方答案覆盖
npm run cli -- db path
npm run cli -- db reset                      # 用种子库重置工作库（--ephemeral/--readonly 下拒绝）
```

### 5.2 内容

```bash
npm run cli -- passage list [--year 2010]
npm run cli -- passage show <id> [--questions] [--with-answers]
npm run cli -- passage search "arts criticism"
npm run cli -- knowledge list
npm run cli -- knowledge show S1
npm run cli -- method clauses
npm run cli -- method parse-sentence "That is why..." --ref 1 --para 1 --sent 0   # 需 LLM
npm run cli -- method assoc-image 1 --kind exam --type scene      # 联想图（需 LLM）
npm run cli -- method assoc-image 1 --kind exam --type vocab      # 词汇联想图（需 LLM）
```

### 5.3 练习与流水线

```bash
npm run cli -- practice grade <passageId> --answers 1=A,2=B,3=C,4=D,5=A [--duration 600]
npm run cli -- practice history
npm run cli -- practice batch --ids 1-10 --official            # 用官方答案批量判分
npm run cli -- practice batch --ids 1-5 --answers-file ans.json  # 自定义答案（按篇目 id 或 year:textNo）
npm run cli -- practice batch --ids 1-68 --official --dry-run    # 只演练，不写库
npm run cli -- practice reveal 1                                 # 官方答案（无 LLM）
npm run cli -- practice diff 1 --q 3 --ai B --official-answer D --reason "AI 当时这样想"  # 需 LLM
npm run cli -- practice diffs 1                                  # 已缓存的差异分析
npm run cli -- pipeline run <passageId> [--answers ...] [--timeout 90] [--no-llm]
npm run cli -- pipeline batch --ids 1-20 --no-llm --timeout 120   # 逐篇跑，汇总成功/失败
npm run cli -- pipeline status <jobId>
npm run cli -- pipeline active <passageId>
npm run cli -- pipeline pause|resume|cancel|retry <jobId>
```

> `--json` 下 `pipeline run` 等待任务结束并返回 `{ timedOut, job }`；退出码：`done` 为 0，否则 1。
> `practice batch` / `pipeline batch` 支持 `--ids 1-10,15` 或 `--from 1 --to 68` 或 `--all`；有失败时退出码 1。
> 流水线阶段：`structure → question → locate → solve → crosscheck`（五个阶段；界面上说的「六步」是做题方法，不是解析阶段）。

### 5.3.1 解析 Agent（分步调用）

```bash
npm run cli -- agent structure 1                      # 结构分析（需 LLM）
npm run cli -- agent questions 1                      # 审题（需 LLM）
npm run cli -- agent questions 1 --json > q.json       # 审题结果落文件，供下一步复用
npm run cli -- agent locate 1 --analysis q.json        # 定位（需 LLM）
npm run cli -- agent locate 1 --from-questions q.json  # 等价写法
npm run cli -- agent locate 1 --analysis '@[{"qNo":1,"qType":"detail"}]'   # 内联 JSON
npm run cli -- agent locate 1 --analysis q.json --json > locate.json
npm run cli -- agent solve 1 --analysis q.json --locate locate.json \
  [--structure s.json] [--answers A,B,C,D,A]           # 解题（需 LLM）
npm run cli -- agent analyses 1 [--kind exam|generated]   # 历史解析列表（无 LLM）
npm run cli -- agent records 1                        # 该篇做题记录（无 LLM）
```

> `--analysis` / `--locate` 接受裸数组，或 `agent questions` / `agent locate` 输出的 `{items:[...]}` 包装；`--structure` 接受裸对象或 `{structure:{...}}`。
> `--answers` 支持顺序字母（`A,B,C,D,A`，按题目顺序映射到题目 ID）与 `题号=字母`（`1=B,2=A`）两种写法。缺 `--analysis` / `--locate` 会以可读错误退出（退出码 1）。

### 5.4 错题 / 洞察 / 生词 / 作文

```bash
npm run cli -- wrong list [--mastered|--unmastered]
npm run cli -- wrong retry <id> --answer B
npm run cli -- wrong unmaster <id>
npm run cli -- wrong remove <id>

npm run cli -- insight stats
npm run cli -- insight summary
npm run cli -- insight review-queue
npm run cli -- insight review-start <wrongId>
npm run cli -- insight review-done <wrongId> [--remembered]
npm run cli -- insight get <wrongId>
npm run cli -- insight analyze <wrongId>          # 需 LLM
npm run cli -- insight recommend [--force]        # 需 LLM
npm run cli -- insight batch --ids 1,2,3          # 批量诊断（需 LLM，最多 50）
npm run cli -- insight save-analysis --wrong 1 --error-type locate --root-cause "定位偏差" --suggestion "先圈关键词"
npm run cli -- insight problems [--limit 8]       # 针对性习题（纯 SQL）
npm run cli -- insight recommendation             # 已缓存的备考建议
npm run cli -- insight list [--wrong 1]           # 感悟笔记列表
npm run cli -- insight save --content "转折词后才是重点" [--wrong 1] [--id 2] [--status attention|understood] [--error-type comprehend]
npm run cli -- insight remove --id 2

npm run cli -- vocab list [--familiarity 0|1|2]
npm run cli -- vocab lookup word --context "..." --passage 1   # 需 LLM
npm run cli -- vocab set <id> 2
npm run cli -- vocab image <id>                   # 需 LLM（绘图渠道）
npm run cli -- vocab remove <id>

npm run cli -- essay list
npm run cli -- essay detail <id>
npm run cli -- essay save --prompt "题目" --title "标题" --content "正文" --type picture
npm run cli -- essay review <id>                  # 需 LLM
npm run cli -- essay drafts
npm run cli -- essay materials
npm run cli -- essay remove <id>

# 作文草稿全流程（对应界面「作文工坊」的接力写作）
npm run cli -- essay draft-start --prompt "<Directions>" --type picture [--mode guided|auto]  # 需 LLM：生成提纲
npm run cli -- essay draft-outline <draftId> [--outline '<json>' | --outline-file outline.json]
npm run cli -- essay draft-write <draftId> [--regen]       # 写当前段（需 LLM）
npm run cli -- essay draft-write-all <draftId>             # 一次写完剩余段（需 LLM，幂等）
npm run cli -- essay draft-revise-outline <draftId> --note "多写一段让步"
npm run cli -- essay draft-revise-para <draftId> 2 --note "缩短并加例子"
npm run cli -- essay draft-confirm-para <draftId> 2 --content "手改后的段落"
npm run cli -- essay draft-status <draftId>
npm run cli -- essay draft-finish <draftId> [--title "标题"]  # 收稿为正式作文
npm run cli -- essay draft-remove <draftId>

# 个人素材（模板 / 句型 / 笔记 / 范文 / 词汇）
npm run cli -- essay material-save --title "开头句" --content "..." --kind sentence [--id 1]
npm run cli -- essay material-remove <id>
```

### 5.5 管理台

```bash
npm run cli -- admin overview
npm run cli -- admin users
npm run cli -- admin user <id>                       # 查看单个用户（带统计）
npm run cli -- admin user <id> --name "新昵称" --role admin
npm run cli -- admin reset-password <id> --password "new-pass" --yes
npm run cli -- admin reset-recovery <id> --question "问题" --answer "答案" --yes
npm run cli -- admin user-data <id>
npm run cli -- admin clear-user <id> --yes
npm run cli -- admin delete-user <id> --yes
npm run cli -- admin settings
npm run cli -- admin set site_name "考研阅读助手"
npm run cli -- admin clause <clauseId> --title "标题" --content "正文"
npm run cli -- admin tickets [--status open|processing|resolved|closed|all]
npm run cli -- admin ticket-reply <ticketId> --content "已处理" [--status resolved]
npm run cli -- admin notice --title "公告" --content "..." [--digest "摘要"]
npm run cli -- admin notice-remove <id>
```

> 删除用户、清空数据、重置密码/找回码属于危险操作，必须显式加 `--yes`；默认用户是 `local` 管理员。

### 5.6 跟我练

```bash
npm run cli -- interactive status 1
npm run cli -- interactive step 1 --q 1 --stage question   # question | locate | solve
npm run cli -- interactive finish 1 --q 1 --answer B --qtype detail --para 2 \
  --reflection "先定位再排除" --score-question --score-locate --score-solve
npm run cli -- interactive history 1
```

### 5.7 备份 / LLM / 通用调用

```bash
npm run cli -- export backup --out ./backup.json
npm run cli -- export import ./backup.json                 # 默认预演
npm run cli -- export import ./backup.json --apply         # 真正写入

npm run cli -- llm setup --base https://api.example.com/v1 --key sk-xxx --model gpt-4o-mini
npm run cli -- llm test
npm run cli -- llm models
npm run cli -- llm route
npm run cli -- llm config

npm run cli -- call passage.list --json
npm run cli -- call passage.detail --input '{"id":1}'
```

### 5.8 AI 出题 / 工单 / 偏好

```bash
npm run cli -- generate create --topic "AI 与教育" --difficulty medium --focus detail,infer  # 需 LLM
npm run cli -- generate list
npm run cli -- generate show <id>
npm run cli -- generate practice <id> --answers 1=A,2=B,3=C,4=D [--duration 300]

npm run cli -- ticket list
npm run cli -- ticket show <id>
npm run cli -- ticket create --title "标题" --content "描述" [--kind bug|suggest|question|other]
npm run cli -- ticket reply <id> --content "补充说明"
npm run cli -- ticket close <id>
npm run cli -- ticket notices

npm run cli -- pref get <key>
npm run cli -- pref set <key> <value>
```

> `generate create` 会先查同话题同难度 1 小时内的缓存，命中则直接复用（不重复消耗额度）；`generate practice` 判分与真题同规则，错题同样入册。

### 5.9 渠道 / 提示词 / 复盘定制卷

```bash
npm run cli -- channel list
npm run cli -- channel test <id> [--model gpt-5.5]
npm run cli -- channel test-image --confirm          # 实际出图试跑（消耗绘图额度）
npm run cli -- channel models <id>                 # 拉取并回写模型列表
npm run cli -- channel add-model <id> <model>
npm run cli -- channel create --name "本地中转" --base https://api.example.com/v1 --key sk-xxx \
  --kind chat --protocol openai --models gpt-4o-mini,gpt-4o --default
npm run cli -- channel update <id> --models a,b --disable
npm run cli -- channel remove <id> --yes

npm run cli -- channel bindings                     # 全站 + 个人绑定列表
npm run cli -- channel bind --role agent_solver --channel 1 --model gpt-5.5 [--effort medium] [--personal]
npm run cli -- channel unbind --role agent_solver [--personal]
npm run cli -- channel set-bindings --file plan.json [--personal]   # 批量草稿式保存
npm run cli -- channel resolve --role agent_solver [--kind chat|image]   # 实际路由（无绑定输出 null）
npm run cli -- channel self-check                   # 渠道连通 + 各角色试跑（需网络/LLM）

npm run cli -- prompt list [--role agent_solver]
npm run cli -- prompt show agent_solver
npm run cli -- prompt save agent_solver --name "我的解题官" --file prompt.txt --personal

npm run cli -- retro for <recordId>
npm run cli -- retro create --record <recordId> [--note "这次总在推断题上多想"]   # 需 LLM
npm run cli -- retro create --passage 1 --kind exam --note "..."                   # 用该篇最近一次交卷
```

> 提示词保存是**追加新版本并停用旧版**，不会物理删除历史；`--personal` 存个人覆盖，缺省写全站（需管理员）。`channel` 的 Key 输出始终掩码。
> `set-bindings` 的 `plan.json` 形如 `[{"role":"agent_solver","binding":{"channelId":1,"model":"gpt-5.5","reasoningEffort":"medium"}},{"role":"agent_reviewer","binding":null}]`；`binding:null` 表示删除该角色绑定（跟随全局）。

### 5.10 账号（注册 / 登录 / 找回 / 资料）

```bash
npm run cli -- auth me
npm run cli -- auth site-info
npm run cli -- auth register --name alice --password secret123 --question "出生地" --answer "杭州"
npm run cli -- auth login --name alice --password secret123
npm run cli -- auth logout                         # 清本地会话字段（CLI 身份仍由 --user 决定）
npm run cli -- auth recovery-question --name alice
npm run cli -- auth reset-password --name alice --answer "杭州" --new-password secret456
npm run cli -- auth change-password --user alice --old-password secret456 --new-password secret789
npm run cli -- auth change-recovery --user alice --password secret789 --question "第一所学校" --answer "实验小学"
npm run cli -- auth update-profile --user alice --name alice2 --avatar A
npm run cli -- auth export-data --user alice2 --out ./alice.json
npm run cli -- auth delete-account --user alice2 --password secret789 --yes

npm run cli -- user list                           # 公开用户列表（ID / 昵称 / 头像 / 注册时间）
```

> CLI 的**业务身份仍由 `--user` 决定**；`auth login` 只验证账号密码并返回接口会话 token，不会把 token 写进配置。要切换用户，用 `--user <id|name>`。注销账号会删除该用户全部练习/错题/生词/个人提示词/绑定，必须加 `--yes`。

---

## 6. 配置 LLM（可选）

优先级：**命令行参数 > 环境变量 > `~/.kaoyan-cli/config.json`**。

```bash
export KAOYAN_LLM_BASE_URL=https://api.example.com/v1
export KAOYAN_LLM_API_KEY=sk-xxx
export KAOYAN_LLM_MODEL=gpt-4o-mini
# 可选：KAOYAN_LLM_IMAGE_MODEL、KAOYAN_LLM_PROTOCOL=openai|anthropic、KAOYAN_LLM_EFFORT
npm run cli -- doctor --check-llm
```

或写入配置文件：

```bash
npm run cli -- llm setup --base <url> --key <key> --model <model>
# 文件权限 0600；只保存到本机，不要提交到仓库
```

不配置 LLM 时：真题、判分、错题、生词本（本地部分）、统计、备份、`pipeline` 的缓存篇目全部可用；AI 类命令会明确报错而不是静默失败。

---

## 7. 大规模调试与自动化

CLI 的设计目标是**可脚本化**：

```bash
# 1) 全部输出走 JSON，配合 jq（-s 关闭 npm 自身横幅，避免污染 stdout）
npm run -s cli -- passage list --json | jq 'length'          # 68
npm run -s cli -- stats --json | jq '{accuracy,totalQuestions}'

# 2) 批量判分：直接用官方答案跑全库（不写库先加 --dry-run）
npm run -s cli -- practice batch --ids 1-68 --official --ephemeral --json | jq '{saved,failed,accuracy}'

# 3) 批量跑解析流水线（仅缓存篇目可离线；逐篇汇总）
npm run -s cli -- pipeline batch --ids 1-20 --no-llm --timeout 120 --json | jq '{done,failed}'

# 4) 自定义答案批量判分（answers.json 的键可以是篇目 id 或 2010:1）
npm run -s cli -- practice batch --ids 1-5 --answers-file answers.json --json

# 5) 固定工作库做可重复回归
npm run cli -- --db /tmp/kaoyan-ci.db --reset db verify
```

退出码约定：`0` 成功；`1` 业务失败/体检不通过；`2` 未知命令。脚本里只需判 `$?`。

仓库自带端到端测试（CI 已接入）：

```bash
npm run cli:test
# 先跑 npm run cli:coverage（137/137 端点覆盖自检，缺失即失败），再跑 27 组断言：
# help/version、doctor、db verify、passage、knowledge/method、
# practice grade、错题闭环、stats、export、call、admin.overview、pipeline、
# practice batch / reveal、pref + generate、ticket 闭环、channel/prompt/retro、
# auth 注册→找回→注销闭环、pipeline batch、llm setup、--ephemeral、--readonly、
# user/channel bindings/resolve、insight list/problems/recommendation、
# agent records/analyses、auth logout、LLM mutation 参数校验错误路径

npm run cli:coverage
# tRPC 端点总数：136 / CLI 已覆盖：136 / 缺失：0
```

LLM 相关路径另有一套**本地 mock 模型**端到端测试，不需要真实密钥：

```bash
npm run cli:test:llm
# 5 组：llm setup/test、generate 命题+判分、practice diff（含缓存命中）、
# essay 草稿全流程+批改、retro 错题定制卷
```

---

## 8. 数据与安全

- 工作库：`~/.kaoyan-cli/work.db`（首次从 `public/offline.db` 复制）；可用 `--db` 指定。
- 配置文件：`~/.kaoyan-cli/config.json`，权限 `0600`，含明文 Key，**不要提交**。
- CLI 不启动 HTTP 服务、不监听端口；所有调用在进程内完成。
- `--readonly` / `--ephemeral` 用于只读审查与并发试验；`db reset` 会覆盖工作库，默认拒绝在只读/内存模式下执行。
- 备份文件是明文 JSON，包含练习记录与作文；分享前先脱敏。

---

## 9. 故障排查

| 现象 | 原因 / 处理 |
|---|---|
| `缺少 public/offline.db` | 先跑 `npm run db:offline`（需要仓库内 `db/dump.tar.gz`） |
| `缺少 dist/cli.mjs` | 先跑 `npm run cli:build`；用 `npm run cli` 会自动构建 |
| `未配置 LLM` | `llm setup` 或传 `--llm-*` / 环境变量；纯离线调试加 `--no-llm` |
| `pipeline` 报未缓存篇目失败 | 离线库只带部分解析缓存；配置 LLM 或换有缓存的篇目 |
| 端口无关 | CLI 不占端口；没有 “端口被占用” 问题 |
| 输出有颜色影响解析 | 加 `--no-color` 或设 `NO_COLOR=1` |
| `--json` 下仍有杂音 | 已保证 warn/fail 走 stderr；如仍混入请附 `2>` 分离后提 issue |

---

## 10. 与 App 的关系

CLI 与 Web / APK 共用：

- 同一套 `api/*Router.ts` 业务逻辑（通过离线 caller 直调）；
- 同一份 `public/offline.db` 种子数据；
- 同一套判分规则（官方答案优先，无答案则跳过并标注）；
- 同一套错题、生词、作文、统计存储结构。

差异只在入口与展示：CLI 输出文本/JSON，App 输出水墨界面。因此 **CLI 的结果可以直接用于校验 App 的业务行为**，反之亦然。
