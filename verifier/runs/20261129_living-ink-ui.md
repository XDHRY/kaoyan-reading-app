# 「纸上功夫 · 活山水」前端视觉重构验收（2026-11-29）

## 参考与构想

- 研究 GitHub `Leonxlnx/shanshui`（MIT）：纯代码水墨的三段景深、近焦远淡、山脚化入纸雾、枯笔边缘、极慢运动；本项目未复制其场景代码，按画理重写轻量 Canvas2D 版本。
- 研究 `DCtheTall/webgl-landscape` 的 Sumi-e 远山思路、`zerosoul/chinese-colors` 与 `liminalpurr/jizhi` 的传统色和东方留白。
- 设计方向：会呼吸的首屏长卷 + 巨型书法题字 + 竖排题跋 + 朱砂落款；全站统一纸纹、装裱、墨钮、滚动晕染和页面转场。动效服务阅读，不引入改变滚动行为的 Lenis，不碰练习/拆句业务逻辑。

## 实现

- 新增 `InkLandscape.tsx`：近崖孤松、四层远山、水纹、朱砂落日、流雾与三只远鸟；静态笔墨一次烘焙，动态层 30fps，后台标签页停笔，reduced-motion 静态呈现。
- 新增 `motion.tsx`：BrushIn 首屏 stagger、Reveal 滚动晕染、CountUp 数字研墨。
- 首页改为全屏活山水、六步木刻长卷、装裱数据卷、继续学习与六处快捷入口；全部原学习链接和公告保留。
- 全站顶栏品牌、滚动收束、页面转场、PaperCard 纸面层次、BrushTitle 书法体系升级；真题库和练习页页头精修。
- 本地 Ma Shan Zheng 字体按全站实际用字子集化，单 WOFF2 约 473 KiB，零外链；附 SIL OFL 许可。动态缺字回退宋体。
- `motion` 为唯一新增运行时依赖；未引入重型 WebGL/滚动劫持。
- Vite `emptyOutDir=false`：规避持久挂载目录在大量小字体文件上的 rmdir ENOTEMPTY；index.html 始终引用最新 hash 资产。

## 验收证据

- `npm run check`：通过。
- `npm test -- --run`：4 文件 37/37 通过。
- `npm run build`：通过。
- 独立临时账号全站只读冒烟：16/16 路由内容正确；山水 Canvas 已绘制、书法字体已加载、移动端无横向溢出、减少动效模式生效；控制台错误 0、HTTP 错误 0。未触发任何 LLM；临时账号和会话已清理。
- 桌面截图：home_living_ink_desktop.png、library_refactor.png、practice_refactor.png；移动端：home_living_ink_mobile.png。
- 生产重启后首页 HTTP 200，单一 `node dist/boot.js` 进程。

## 非本轮阻断

- 既有 `ui_sentence_v58.py` 的句子点击后 scrollY 687→687、面板原位、无遮罩、拆解后 scrollY 仍稳定均通过；文本拆句接口返回 500，导致“拆解完成”和“控制台零报错”两项失败。该测试账号走文本模型服务，失败不是本轮视觉/布局改动造成；未为制造通过而改真实渠道或 Key。

## 边界

- 本轮是“全站设计系统 + 首页/真题库/练习页关键界面”重构，其余页面通过共享标题、卡片、顶栏和转场统一升级，并非 20 个页面逐页重新排版。
- 山水为 Canvas2D 艺术方向，不是 WebGL 流体模拟；性能、可测试性和 reduced-motion 优先。
