# Verifier 索引（append-only）

## v1 — 2026-08-03
- 位置：verifier/v1/
- 度量：
  1. `test_v5_api.py`（A/B/C/D 四套件，60+ 断言）全绿
  2. `test_pipeline_v5.py` 流水线端到端（五段齐全/官方优先/reflection/methodRefs/闭环）
  3. `quality_review.py` 92 条质量量规回归
  4. `smoke_v5.py` Playwright 冒烟（游客/签到/沉浸/移动/控制台0报错）
  5. `tsc --noEmit` 0 错误 + `npm run build` 成功
  6. ≥3 角色扮演（萌新/老手/管理员）
- 与前一版差异：首版。
- 运行记录：verifier/runs/（每次执行追加带时间戳的记录）

## v2 — 2026-08-03
- 位置：verifier/v2/CRITERIA.md
- 新增度量：首屏秒开(≤4s)/listen先于bootstrap/API悬挂上限15s/端口独占
- 触发：用户反馈预览"卡卡的进不去"；根因=bootstrap阻塞listen+vite抢占端口

## v3 — 2026-08-03
- 位置：verifier/v3/CRITERIA.md
- 度量：F1 复盘定制卷(5条)/F2 参与式解题(4条)/F3 增强(2条) + 不回退红线
- 与 v2 差异：从"可用性"转向"新功能验收"；保留 v1/v2 全部既有度量

## v4（2026-08-03）
三角色全功能遍历 + 使用手册栏目。标准：verifier/v4/CRITERIA.md；记录：runs/20260803_v52.md。结果：全绿交付。

## v5（2026-08-03）
工单与公告中心（反馈印/截图/处理路线/管理台/历期公告）。标准：verifier/v5/CRITERIA.md；记录：runs/20260803_v53.md。结果：全绿交付。

## v6（2026-08-03）
第七期公告 + 首页横幅摘要化 + 全站八路审览 + 项目结构文档。标准：verifier/v6/CRITERIA.md；记录：runs/20260803_v54.md。结果：全绿交付（横幅全文上墙/测试污染公告榜/游客落错页签三个真实缺陷已闭环）。
- [20260803_v56](runs/20260803_v56.md) — v5.6：作文假推进根因修复（容错提取）+ 同类排查 extractItems；双模式写作（接力引导/一气呵成 + 按意见进化）；名师提示词提质；52 过 0 挂三角色 + 全量回归绿
- [20260803_v57](runs/20260803_v57.md) — v5.7：作文全链路 6 漏洞根因修复（guided 缺 invalidate、末段闸门、进化编辑框同步、auto 同路径、批改加厚、短题目校验）+ 草稿丢弃；真人级 UI 测试 22/0 + 边界 26/26 + 五套回归全绿
