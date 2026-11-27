# 联想图角色、路由、错误与图片存储根修验收（2026-11-28）

## 范围与原则

- 目标：修复 `agent_assoc` 未注册、个人默认对话不回落、文本/绘图错误混报、绘图自检假阳性、HTTP 200 空图片假成功，以及多 MB base64 图片直接入库。
- 真实正样本：`exam/refId=1`（2010 年 Text 1）。验收前 SQL 确认 `assoc-meta`、`assoc-image-scene`、`assoc-image-vocab` 均不存在；没有使用 65/66 的旧缓存充当修复证据。
- 未修改任何真实用户 Key，未清空数据库或缓存。负向用例均使用独立临时账号、独立随机无效 Key；结束后已清理。
- 最终真实用户的 `agent_assoc` 精确绑定为个人 `chatgpt / grok-4.7`，这是通过正式保存接口及浏览器 UI 保存，不是手工补库交差。

## 实现核验

1. `BINDING_ROLES` 注册 `agent_assoc`（联想图教学设计师，chat）；设置页、路由表与自检共用注册表。
2. `resolveBinding` 固定六级顺序：个人精确 → 个人 default_kind → 全站精确 → 全站 default_kind → 当前用户个人可用渠道 → 全站可用渠道；保留 enabled、kind、归属和模型清单校验。
3. `method.assocImage` 返回稳定阶段：cache_read / load_content / assoc_meta / image_generate / cache_write；展示实际渠道和模型，错误只保留安全消息，不向前端返回原始堆栈。
4. 默认绘图自检只验证鉴权/模型列表并标 `partial=true`；独立 `channel.testImage({confirm:true})` 真实调用 images/generations，并验证响应结构、格式与解码。
5. `callImage` 拒绝空 data、空首项、缺少 b64_json/url 的 HTTP 200；图片 MIME 由文件头确定。
6. 新成图写 `data/assoc-images/`，DB 仅存 imageRef、mime、sizeBytes、sha256、captionZh、links；旧 data URL 缓存继续兼容，未迁移、未清空。

## 真实正向结果

| 项目 | 首次真实生成 | 新会话/刷新后缓存 |
| --- | --- | --- |
| scene | cached=false；77.106 s；响应 3,173,930 B；PNG 2,380,008 B；1536×1024 | cached=true；约 0.50 s；响应 3,173,732 B；浏览器实际解码成功 |
| vocab | cached=false；28.438 s；响应 1,559,857 B；PNG 1,168,938 B；1752×897 | cached=true；约 0.43 s；响应 1,559,747 B；caption 与 7 条 links 完整 |

- scene 的文本路由：个人默认 `chatgpt / grok-4.7`（channel 4261253，source=personal_default）。
- scene/vocab 的绘图路由：个人精确 `image / gpt-image-2.6-flare`（channel 4291253，source=personal）。
- vocab 复用 scene 阶段已生成的 assoc-meta，没有重复调用文本模型。
- 精确绑定保存后 routeMap：`agent_assoc → chatgpt / grok-4.7`，source=personal。
- 独立实际出图试跑成功：约 12.5 s，PNG 952,500 B，实际解码通过；浏览器另一次 UI 试跑约 12.8 s 也通过。
- selfCheck 共列出 18 个角色、6 个可见渠道；agent_assoc 真实文本试跑通过；default_image 与个人 image 渠道均明确显示 partial 和“尚未验证实际出图”。
- 浏览器实际完成：清空个人精确 → 个人默认徽标；重新选择并保存 → 个人精确徽标；实际出图取消时不发请求，确认后独立结果区显示真实路由、耗时和解码结果。
- 生产进程重启后再次执行 scene/vocab 页面加载与刷新，仍全部 cached=true；控制台 0 错误，0 个 404。

## 缓存与响应体验证

- assoc-meta：analysis 24450001，payload 2,038 B。
- assoc-image-scene：analysis 24450002，payload 388 B，无 `image` 字段；文件 2,380,008 B，SHA-256 匹配。
- assoc-image-vocab：analysis 24450003，payload 1,163 B，无 `image` 字段；文件 1,168,938 B，SHA-256 匹配；caption 与 7 条 links 完整。
- API 仍为兼容现有前端返回 data URL，因此响应体仍约 1.56–3.17 MB；本轮消除的是 DB 多 MB base64 存储，不把大响应伪称为已彻底取消。

## 负向结果

- 独立无效文本渠道：generated/8540002，stage=assoc_meta，保留 401 / Invalid API key，展示独立文本渠道与 gpt-4o-mini，无成图缓存。
- 独立无效绘图渠道：generated/8540003，预置合法 assoc-meta，stage=image_generate，保留 401 / Invalid API key，展示独立绘图渠道与 gpt-image-1，未重新提炼 meta，无成图缓存。
- 浏览器分别显示“视觉素材提炼失败（文本渠道/模型）”与“图片生成失败（绘图渠道/模型）”，均显示实际路由、完整安全原因与“重试生成”；不再出现“暂时没画成”。
- 临时用户、渠道、绑定、会话、生成题和对应 analyses 均已删除；最终复核临时残留为 0。

## 自动与既有回归

- `npm run check`：通过。
- `npm test`：4 个文件，37/37 通过。其中绑定矩阵 10 项、绘图响应 10 项、图片安全/存储 10 项、既有质量门 7 项。
- `npm run build`：通过。
- 既有 `ui_sentence_v58.py`：7/7 通过，原位拆句、滚动位置与控制台检查均正常。
- 真实 API 正向报告保留 46 项通过记录；另有 1 项初跑失败是测试器用 JSON 字符串比较对象字段顺序，改结构化比较后通过，原始日志保留。
- 真实 API 负向：8/8；负向浏览器：7/7。
- 正向浏览器最终场景全部通过；报告另保留 1 项初跑历史查询等待不足的测试器失败，增加等待后首次进入、刷新、重启后场景均通过。

## 旧套件阻断（不伪报全绿）

- `smoke_v53_v58.py`：旧 `v53reporter` 账号的既有测试密码已失效，登录返回 401，因此反馈表单后续步骤未执行；本轮未修改个人中心或该账号。
- `edge_v57.py`：旧测试用户未配置有效个人文本渠道，作文 startDraft 回落到失效全站 Key，返回 401 INVALID_API_KEY；不是联想图链路。未为制造通过而复制真实用户 Key 或修改真实渠道。
- 因而本轮不宣称历史所有高成本流水线/92 条质量量规重新执行通过；本轮聚焦根修的真实文本、真实绘图、缓存、浏览器与新增/既有可运行回归均已如上列出。

## 安全与剩余边界

- 对 dist、api、src、contracts 和本轮 tmp_tests 共 400 个文件扫描全部已配置渠道 Key，匹配数为 0。
- WebP/GIF 当前做强文件头、大小限制与缓存引用校验，但未像 PNG/JPEG 一样做完整像素解码；当前真实绘图渠道实测返回 PNG。
- 图片 URL 仅允许公网 https，拦截常见内网/回环地址、禁止重定向、60 秒超时并流式限制 12 MiB。
