# 截图清单与生成规范（SCREENSHOTS）

> 本文说明 `docs/screenshots/` 的用途、文件对应页面、尺寸与命名规范，以及如何重新生成。
> 截图用于 README、功能导览与发布说明；**不得包含真实密钥、真实用户名、私人渠道地址或开发者本机绝对路径**。

## 一、清单

| 文件 | 页面 / 内容 | 生成方式 |
|---|---|---|
| `01-launch.png` | 启动加载页 | 历史截图，暂未纳入自动脚本 |
| `02-home.png` | 首页 · 水墨长卷 | `npm run shots` |
| `03-exam-library.png` | 真题藏卷 · 年份索引 | `npm run shots` |
| `04-passages.png` | 2020 年卷 · 四篇文章列表 | `npm run shots`（自动点选年份） |
| `05-reading.png` | 文章精读 · 点词查词 | `npm run shots` |
| `06-practice.png` | 跟我练 · 每一步你先来 | `npm run shots` |
| `07-pipeline.png` | 交卷面板 · 五段式解析入口 | `npm run shots`（自动滚动到底部） |
| `08-wrong-questions.png` | 错题本 · 待攻克 / 已掌握 | `npm run shots` |
| `09-dunwu.png` | 顿悟室 · 顶部总览 | `npm run shots` |
| `10-essay.png` | 作文工坊 · 双模式与素材库 | `npm run shots` |
| `11-vocab.png` | 生词本 · 熟悉度分级 | `npm run shots` |
| `12-stats.png` | 学习统计 · 分源看板 | `npm run shots` |
| `13-ai-proposition.png` | AI 出题 · 主题与难度 | `npm run shots` |
| `14-settings.png` | 设置中心 · 外观 / 备份 / API 节点 | `npm run shots` |
| `15-more.png` | 全部去处 · 移动端抽屉 | `npm run shots`（自动点开「更多」） |
| `16-history.png` | 学习档案 · 交卷记录 | `npm run shots` |
| `17-tickets.png` | 工单中心 | `npm run shots` |
| `18-prompts.png` | 提示词资产 | `npm run shots` |
| `19-admin.png` | 管理台 | `npm run shots` |
| `20-insight.png` | 错因概览 · 六分法 | `npm run shots`（自动切换「错因概览」） |
| `21-sop.png` | SOP 图谱 · 六步法条款 | `npm run shots` |
| `22-sentence.png` | 长难句原位拆解 | `npm run shots`（自动进入长难句模式并点句） |
| `23-analysis.png` | 逐题解析 · 五段链路 | `npm run shots`（自动作答、交卷、展开第 1 题） |
| `24-cli.png` | CLI · help / doctor / batch | `npm run shots:cli` |

## 二、尺寸与命名

| 类型 | 尺寸 | 说明 |
|---|---|---|
| 界面截图 | **720 × 1280** | 移动端 9:16 视口，`deviceScaleFactor=1` |
| CLI 截图 | **2620 × 3122** | 终端风格页面，CSS 视口 1310 × 940，`deviceScaleFactor=2`，`captureBeyondViewport` |

命名规范：

- `NN-kebab-case.png`，两位序号 + 小写英文短横线；不要用空格、中文或大写。
- 序号按功能顺序递增；新增截图取未使用序号，不复用旧编号。
- 文件名与页面语义一致，例如 `05-reading.png`、`08-wrong-questions.png`。
- 同一页面若有多状态，用后缀区分，例如 `20-insight.png` 表示错因概览。

## 三、重新生成

前置条件：

- Node.js ≥ 20、已安装依赖（`npm ci`）。
- 本机有 Chrome / Chromium；非标准路径用 `CHROME_PATH=/path/to/chrome` 指定。
- `dist/public` 已构建；`public/offline.db` 已存在（不存在时先跑 `npm run db:offline`）。

```bash
npm run build            # 构建 dist/public
npm run db:offline       # 可选：public/offline.db 不存在时生成
npm run shots            # 生成 02-23 页面截图
npm run cli:build        # 构建 dist/cli.mjs，供 CLI 截图使用
npm run shots:cli        # 生成 24-cli.png
```

只重拍一张：

```bash
ONLY=05-reading npm run shots
ONLY=22-sentence npm run shots
```

脚本细节：

- 页面截图脚本：`scripts/capture-screenshots.mjs`，默认端口 `8127`（应用）与 `9337`（CDP）。
- CLI 截图脚本：`scripts/capture-cli-screenshot.mjs`，默认端口 `9338`（CDP）。
- 页面截图会把 `public/offline.db` 复制到临时目录，再启动本地静态服务器与 headless Chrome；不会连接生产库。
- 新增页面时，在 `SHOTS` 数组追加 `{ file, route, marker, action? }`：`marker` 用于等待页面关键文字出现，`action` 用于点选年份、切换 Tab、交卷等交互。

## 四、隐私检查

生成后逐张确认：

- 不出现真实 API Key、真实昵称、真实邮箱或手机号。
- 不出现私人渠道名称、Base URL、内网 / 回环地址。
- 不出现 Windows 用户目录、盘符临时目录、Linux 用户主目录等开发者本机路径。

当前脚本已做的保护：

- 页面截图使用内容快照生成的离线库：`users=1`（`local` 演示账号）、`channels=0`、`bindings=0`。
- CLI 截图使用临时 `KAOYAN_CLI_HOME`，不读取开发者本地 CLI 配置；输出中的仓库根路径会替换为 `<repo>`。
- 截图中不显示任何真实渠道或密钥；上游示例统一使用 `https://api.example.com/v1` 与 `sk-xxx` 占位符。

可复现检查：

```bash
git grep -nE 'sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY' \
  -- README.md README.en.md docs || echo "OK"
npm run cli -- doctor --json --ephemeral | grep -E '"(users|channels|bindings)"'
```

## 五、已知限制

- `01-launch.png` 为历史启动页截图；启动动画时序短，当前脚本未做稳定捕获，README 未使用该图。
- 错题本、生词本等个人数据页默认展示**空状态**：公开种子库不包含个人记录，这是刻意的隐私选择；需要展示填充态时，请用本地演示库单独拍摄，且不要提交真实数据。
- 无 Chrome / Chromium 时，`shots:cli` 会跳过并退出 0；页面截图会报错退出，需要先安装浏览器或用 `CHROME_PATH` 指定。

## 六、相对链接检查

提交文档前，在仓库根目录运行以下一次性检查（扫描 README 与 docs 中的相对链接）：

```bash
python3 - <<'PY'
import pathlib, re, urllib.parse, sys
root = pathlib.Path('.')
files = [pathlib.Path('README.md'), pathlib.Path('README.en.md'), *pathlib.Path('docs').glob('*.md')]
bad = []
for f in files:
    text = f.read_text(encoding='utf-8')
    text = re.sub(r'```.*?```', '', text, flags=re.S)  # 跳过代码块
    text = re.sub(r'`[^`]*`', '', text)                # 跳过行内代码
    for m in re.finditer(r'\[[^\]]*\]\(([^)]+)\)', text):
        target = m.group(1).strip()
        if target.startswith(('http://', 'https://', 'mailto:', '#')):
            continue
        target = target.split('#', 1)[0]
        if not target:
            continue
        p = (f.parent / urllib.parse.unquote(target)).resolve()
        if not p.exists():
            bad.append(f'{f}: {m.group(1)}')
print('\n'.join(bad) if bad else 'OK: all relative links resolve')
sys.exit(1 if bad else 0)
PY
```

> 说明：该命令只检查文件是否存在，不校验锚点文本；新增/改名文档后请同时更新 [docs/README.md](README.md) 与本清单。
