# 分支与发布策略（BRANCHES）

> 更新日期：2026-12-18。本文说明当前分支格局、归档标签、发布流程与版本时间线。
> 相关文档：[CHANGELOG.md](../CHANGELOG.md) · [docs/STATUS.md](STATUS.md) · [docs/部署指南.md](部署指南.md)

## 一、当前分支

| 分支 | 状态 | 用途 / 说明 |
|---|---|---|
| `main` | **唯一开发主线** | 已包含视觉线、离线 APK、CLI 与安全成果；日常提交、PR、CI 都以这里为准 |
| `release/v5.13.0` | **当前发布线** | 与 `main` 同一提交；tag `v5.13.0` 为预发布（debug APK），正式签名构建完成后在此继续维护 |
| `release/v5.12.6` | **历史冻结** | v5.12.6 发布线（当前 Latest 稳定版），只保留用于追溯；不再接受新功能 |

已清理 / 归档：

| 名称 | 处理 | 说明 |
|---|---|---|
| `feat/offline-cli` | 已删除 | 离线直跑、精简 CLI、安全加固的来源分支；内容已在 `main` 历史中 |
| `integration/unified` | 已删除 | 视觉线与离线 / CLI / 安全线的并集；末端树与 `main` 完全一致 |
| `test/middleware-guards-20260918` | 已删除 | 认证守卫补测已并入 `main` |
| `test/official-answer-precedence-20260918` | 已删除 | 官方答案优先判分补测已并入 `main` |
| `packaging/exe-apk` | 已删除，保留归档 tag | 归档标签：`archive/packaging-exe-apk-20260809` |
| `v6.0.0` | 已改名归档 | 归档标签：`archive/v6.0.0-packaging-20260809`；原 tag 已删除，避免被误读为 v5.12.6 之后的版本 |

> 删除前已核对：`feat/offline-cli` 相对 `main` 无领先提交；`integration/unified` 的树与 `main` 对应提交逐字节一致。需要追溯时用 tag 或 `main` 历史，不再保留分支。

## 二、分支命名与保护

- `main`：唯一常驻开发分支；要求 CI 通过后再合并。
- `release/x.y.z`：发布线。只允许版本号、发布说明、构建配置与必要修复。
- `feat/<topic>`：功能分支，从 `main` 切出，合并后删除。
- `fix/<topic>`：缺陷修复分支，从 `main` 切出，合并后删除。
- `test/<topic>-<yyyymmdd>`：一次性测试分支，验证完即删；不要长期保留。
- `archive/<name>-<yyyymmdd>`：**标签**而非分支，用于冻结已删除分支的末端快照。

## 三、发布流程

```
main ──► release/x.y.z ──► tag vX.Y.Z ──► GitHub Release ──► 回归验证
```

1. **切发布线**：从 `main` 创建 `release/x.y.z`。
2. **版本与说明**：更新 `package.json` 的 `version` 与 `CHANGELOG.md`（版本号规则为 `v5.x.y`）。
3. **门禁全绿**：
   ```bash
   npm run check
   npm run lint
   npm test
   npm run db:offline
   npm run cli:test
   npm run build
   ```
4. **构建公开资产**：Android 公共 APK、Windows 公共 EXE（便携 + 安装）。公开构建**不含任何 API 密钥**；签名材料与私有构建不进入仓库。
5. **打标签**：在发布线末端创建 `vX.Y.Z` 标签并推送。
6. **创建 GitHub Release**：上传 APK / EXE 资产，正文引用 `CHANGELOG.md` 对应条目；核对文件名与版本号一致。
7. **发布后回归**：从 Release 重新下载资产，做安装 / 启动 / 健康检查；记录验收结果。
8. **回收发布线**：发布线可保留为历史冻结，或在下一个小版本发布后删除；`main` 始终保留全部代码历史。

### Android 签名变更

v5.12.6 起使用新的 Android 签名证书，**不能覆盖安装 v5.12.5**。发布说明必须提示用户：先导出数据 → 卸载旧版 → 安装新 APK → 导入备份。签名文件不随仓库分发。

### 回退

- 代码回退：`git checkout v5.10.0`（或任意 commit SHA），详见 [开发指南.md](开发指南.md) 第六节。
- 发布回退：保留旧 Release 资产，不删除历史版本；在 Release 说明中标注推荐版本。

## 四、时间线

| 时间 | 版本 / 事件 | 要点 |
|---|---|---|
| 2026-08-05 | v5.9 | 解题提速、拆句提质、API 设置可视化 |
| 2026-08-08 | v5.10 | GitHub 交付、时区 / 构建门禁 / 快照还原修复 |
| 2026-08-08 | v5.11 | SSRF 加固、归档排序内存修复、边界测试 137 项 |
| 2026-12-17 | v5.12.6 | 安全加固（渠道 URL 边界、官方答案判分锁定）；Android 签名变更 |
| 2026-12-18 | 统一线并入 `main` | 水墨视觉重构 + 离线 APK + CLI + 安全成果的并集 |
| 2026-12-18 | v5.13.0 预发布 | CLI 覆盖 137 端点、隐私脱敏快照、README / 文档 / 截图重建；资产为 debug 未签名 APK |
| 计划中 | v5.13.0 正式版 | 签名 APK、Windows 包与发布后回归；完成后转为 Latest |

> v5.12.2 / v5.12.3 / v5.12.4 / v5.12.5 的细节见 [CHANGELOG.md](../CHANGELOG.md)。`v6.0.0` 属于另一条孤立打包线，不代表本主线版本顺序。
