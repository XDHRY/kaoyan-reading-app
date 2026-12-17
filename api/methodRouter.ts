import { z } from "zod";
import { and, asc, desc, eq } from "drizzle-orm";
import { createRouter, publicQuery, privateQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { methodClauses, sentenceAnalyses, analyses } from "@db/schema";
import { callChat, callImage, resolveBinding, type ResolvedBinding } from "./channelRouter";
import { buildMethodContext } from "./lib/methodKnowledge";
import { loadContent, passageTextOf, chatJson, promptOf } from "./lib/agentCore";
import {
  assocDataUrl,
  materializeAssocImage,
  materializeLegacyDataUrl,
  readAssocImage,
  saveAssocImage,
} from "./lib/assocImageStore";

const SENTENCE_PARSE_FALLBACK = `你是考研英语长难句拆解教练，面向零基础学生。你的拆解会被直接展示，学生要靠它在考场上独立拆掉任何长难句——所以每一步都必须可操作、可复现，不许出现"凭感觉"的切分。
严格按"三步拆分法"拆解给定句子：
第一步：标点断开（逗号/分号/冒号/破折号切意群）；
第二步：复合句断开（并列句在并列连词处断；从句从引导词到下一个谓语前）；
第三步：主干与修饰断开（从介词/形容词/非谓语开始到名词结束是修饰，其余是主干）。
输出 JSON：{
  "segments": [{"text": "片段原文", "role": "主干/从句/并列/修饰/插入", "zh": "该片段汉语翻译"}],
  "skeleton": "句子主干原文（只保留主谓宾/主系表核心，全部修饰剔除后的最短完整句）",
  "skeletonZh": "主干汉语翻译",
  "fullZh": "全句通顺汉语翻译（重新组织语序，符合中文表达习惯，不是片段翻译的拼接）",
  "flow": ["意群串联（3~5 步）：按英文原序把句子的意思一层层讲出来，每一步只加一个意群、说明它和前面是什么关系——模拟学生在考场上'顺读'这句话的真实过程"],
  "grammar": [{"point": "语法点（如定语从句/同位语/非谓语）", "explain": "它在本句中修饰谁、起什么作用、为什么放在那里（60字内，必须落到本句的词上，禁止百科式讲语法）"}],
  "steps": ["第一步：本句有哪些标点、在哪里断、断出什么（具体到本句）", "第二步：有没有并列连词/从句引导词、从句从哪到哪、什么从句", "第三步：主干是哪几个词、哪些是修饰、各修饰谁"]
}
铁律：
1. segments 只切有意义的意群，禁止把单个标点（如冒号、逗号）单独列为一个片段；冒号/破折号后若是完整主句，必须整句保留为一个主干片段，不许拆碎；
2. 片段 zh 翻译该片段即可；fullZh 必须重组语序、通顺成文，两者分工不同；
3. skeleton 是"剔除全部修饰后的最短完整句"，只允许一层核心；若主干带宾语从句且缺它意思不完整，可保留宾语从句；
4. steps 必须落到本句具体的词（如"没有 and/but/or/so，也没有 that/which 引导词，所以不做复合句断开"），禁止写套话；
5. flow 是本拆解的灵魂：学生读完 flow 应该能自己把这句话顺下来——每步格式"先看X（什么意思）→ 再看Y（和X的关系/补充什么）"；
6. grammar 只挑本句真正影响理解的 2~4 个点，每个都必须说清"修饰谁"；
7. 所有英文术语必须附中文翻译，如 attributive clause（定语从句）。`;

const kindEnum = z.enum(["exam", "generated"]).default("exam");

const assocMetaSchema = z.object({
  scene: z.object({
    conceptEn: z.string().min(1),
    elementsEn: z.array(z.string()).default([]),
    relationsEn: z.array(z.string()).default([]),
    captionZh: z.string().default(""),
  }),
  vocab: z.object({
    terms: z.array(z.object({ en: z.string().min(1), zh: z.string() })).default([]),
    links: z.array(z.object({ from: z.string(), to: z.string(), relation: z.string(), zh: z.string().optional() })).default([]),
    captionZh: z.string().default(""),
  }),
});
type AssocMeta = z.infer<typeof assocMetaSchema>;
type AssocStage = "cache_read" | "load_content" | "assoc_meta" | "image_generate" | "cache_write";
interface AssocRoute {
  channelId: number;
  channelName: string;
  model: string;
  source: string;
}
interface AssocLink {
  from: string;
  to: string;
  relation: string;
  zh?: string;
}
interface AssocImageResult {
  image: string | null;
  cached: boolean;
  stage: AssocStage | null;
  reason: string | null;
  channelName: string | null;
  model: string | null;
  captionZh: string;
  links: AssocLink[];
  routes: { assocMeta: AssocRoute | null; image: AssocRoute | null };
  sizeBytes: number | null;
}

function safeAssocReason(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : fallback;
  return (raw || fallback)
    .replace(/Bearer\s+\S+/gi, "Bearer [已隐藏]")
    .replace(/sk-[A-Za-z0-9_-]+/g, "[已隐藏]")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 800);
}

function routeOf(resolved: ResolvedBinding): AssocRoute {
  return {
    channelId: resolved.channel.id,
    channelName: resolved.channel.name,
    model: resolved.model,
    source: resolved.source ?? "unknown",
  };
}

function assocResult(patch: Partial<AssocImageResult> = {}): AssocImageResult {
  return {
    image: null,
    cached: false,
    stage: null,
    reason: null,
    channelName: null,
    model: null,
    captionZh: "",
    links: [],
    routes: { assocMeta: null, image: null },
    sizeBytes: null,
    ...patch,
  };
}

export const methodRouter = createRouter({
  /** 方法条款库（SOP 页 / 方法应用卡展示） */
  clauses: publicQuery.query(async () => {
    const db = getDb();
    return db.select().from(methodClauses).orderBy(asc(methodClauses.sortOrder));
  }),

  /** 长难句三步拆解：缓存优先，否则 AI 拆解后落库；真题与 AI 生成题同等待遇 */
  parseSentence: privateQuery
    .input(
      z.object({
        kind: kindEnum,
        refId: z.number(),
        paraNo: z.number().min(1),
        sentIdx: z.number().min(0),
        sentence: z.string().min(4).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const cached = await db.query.sentenceAnalyses.findFirst({
        where: and(
          eq(sentenceAnalyses.source, input.kind),
          eq(sentenceAnalyses.passageId, input.refId),
          eq(sentenceAnalyses.paraNo, input.paraNo),
          eq(sentenceAnalyses.sentIdx, input.sentIdx),
        ),
      });
      if (cached) return { analysis: cached.payload, model: cached.modelUsed, cached: true };

      const resolved = await resolveBinding("sentence_parser", "chat", ctx.user?.id);
      if (!resolved) throw new Error("没有可用的对话渠道，请先在「模型」里配置");
      const system = SENTENCE_PARSE_FALLBACK + (await buildMethodContext("sentence_parser"));
      const result = await callChat(
        resolved.channel,
        resolved.model,
        [
          { role: "system", content: system + "\n\n只输出合法 JSON，不要任何其他文字。" },
          { role: "user", content: input.sentence },
        ],
        { maxTokens: 4096, reasoningEffort: resolved.reasoningEffort },
      );
      const text = result.content.trim().replace(/^```(?:json)?|```$/g, "").trim();
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      if (start === -1 || end === -1) throw new Error("模型未返回 JSON，请重试");
      const payload = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      // 先查后改：兼容 MySQL/SQLite，避免 onDuplicateKeyUpdate（仅 MySQL 方言）
      const keyWhere = and(
        eq(sentenceAnalyses.source, input.kind),
        eq(sentenceAnalyses.passageId, input.refId),
        eq(sentenceAnalyses.paraNo, input.paraNo),
        eq(sentenceAnalyses.sentIdx, input.sentIdx),
      );
      const existing = await db.query.sentenceAnalyses.findFirst({ where: keyWhere });
      if (existing) {
        await db
          .update(sentenceAnalyses)
          .set({ payload, sentence: input.sentence, modelUsed: result.model })
          .where(keyWhere);
      } else {
        await db
          .insert(sentenceAnalyses)
          .values({
            source: input.kind,
            passageId: input.refId,
            paraNo: input.paraNo,
            sentIdx: input.sentIdx,
            sentence: input.sentence,
            payload,
            modelUsed: result.model,
          });
      }
      return { analysis: payload, model: result.model, cached: false };
    }),

  /** SOP 联想图（可选附加，不自动生成）：
   *  scene —— 全文景象联想图：把全文的局面浓缩成一个具象场景，辅助整体记忆与联想；
   *  vocab —— 核心词汇连锁图：把文中最能串联主旨的实词画成带关系标签的网络图。
   *  提示词由文本模型先从原文精确提炼「元素 + 关系」，再交给绘图模型——关系精确优先于风格。
   *  两层缓存：提炼结果（assoc-meta）与成图（assoc-image-{type}）都按篇章缓存。 */
  assocImage: privateQuery
    .input(z.object({ kind: kindEnum, refId: z.number(), type: z.enum(["scene", "vocab"]) }))
    .mutation(async ({ ctx, input }): Promise<AssocImageResult> => {
      const db = getDb();
      const uid = ctx.user.id;
      const imgKey = `assoc-image-${input.type}`;
      const routes: AssocImageResult["routes"] = { assocMeta: null, image: null };
      const cacheWarnings: string[] = [];
      const fail = (stage: AssocStage, reason: string, resolved?: ResolvedBinding | null) =>
        assocResult({
          stage,
          reason,
          channelName: resolved?.channel.name ?? null,
          model: resolved?.model ?? null,
          routes,
        });

      // 图片缓存：新记录只存文件引用；旧 data URL/远程 URL 原样兼容，不迁移、不清空。
      let cached: typeof analyses.$inferSelect | undefined;
      try {
        cached = await db.query.analyses.findFirst({
          where: and(
            eq(analyses.source, input.kind),
            eq(analyses.passageId, input.refId),
            eq(analyses.modelUsed, imgKey),
          ),
          orderBy: desc(analyses.id),
        });
      } catch (e) {
        return fail("cache_read", `联想图缓存读取失败：${safeAssocReason(e, "数据库读取异常")}`);
      }
      if (cached) {
        try {
          const p = cached.payload as {
            image?: unknown;
            imageRef?: unknown;
            captionZh?: unknown;
            links?: unknown;
          };
          const material = typeof p.imageRef === "string" && p.imageRef
            ? await readAssocImage(p.imageRef)
            : typeof p.image === "string" && p.image.startsWith("data:")
              ? materializeLegacyDataUrl(p.image)
              : typeof p.image === "string" && p.image
                ? await materializeAssocImage({ url: p.image })
                : null;
          if (material) {
            return assocResult({
              image: assocDataUrl(material),
              cached: true,
              captionZh: typeof p.captionZh === "string" ? p.captionZh : "",
              links: Array.isArray(p.links) ? p.links as AssocLink[] : [],
              sizeBytes: material.bytes.length,
            });
          }
        } catch {
          // 损坏/过期的历史缓存按未命中处理；保留旧行，新生成记录会成为最新缓存。
        }
      }

      let content: Awaited<ReturnType<typeof loadContent>>;
      try {
        content = await loadContent(input.kind, input.refId);
      } catch (e) {
        return fail("load_content", `篇章内容读取失败：${safeAssocReason(e, "无法读取篇章")}`);
      }
      const text = passageTextOf(content.paragraphs);

      // 第一层：精确提炼视觉素材（元素 + 关系），按篇章缓存。
      let meta: typeof analyses.$inferSelect | undefined;
      try {
        meta = await db.query.analyses.findFirst({
          where: and(
            eq(analyses.source, input.kind),
            eq(analyses.passageId, input.refId),
            eq(analyses.modelUsed, "assoc-meta"),
          ),
          orderBy: desc(analyses.id),
        });
      } catch (e) {
        return fail("cache_read", `视觉素材缓存读取失败：${safeAssocReason(e, "数据库读取异常")}`);
      }
      const cachedMeta = meta ? assocMetaSchema.safeParse(meta.payload) : null;
      let metaPayload: AssocMeta | undefined = cachedMeta?.success ? cachedMeta.data : undefined;
      if (!metaPayload) {
        let textResolved: ResolvedBinding | null = null;
        try {
          textResolved = await resolveBinding("agent_assoc", "chat", uid);
          if (!textResolved) throw new Error("agent_assoc 没有可用的文本渠道，请配置个人精确绑定或个人 default_chat");
          routes.assocMeta = routeOf(textResolved);
          const system = await promptOf("agent_assoc", ASSOC_META_FALLBACK, uid);
          const { data } = await chatJson<unknown>(
            "agent_assoc",
            system,
            `文章标题：${content.title}\n\n${text}`,
            { maxTokens: 4096, userId: uid, resolved: textResolved },
          );
          const parsed = assocMetaSchema.safeParse(data);
          if (!parsed.success) throw new Error("文本模型返回的视觉素材结构不完整（需要 scene 与 vocab）");
          metaPayload = parsed.data;
        } catch (e) {
          return fail("assoc_meta", safeAssocReason(e, "视觉素材提炼失败"), textResolved);
        }
        try {
          await db.insert(analyses).values({
            source: input.kind,
            passageId: input.refId,
            payload: metaPayload as Record<string, unknown>,
            modelUsed: "assoc-meta",
          });
        } catch (e) {
          cacheWarnings.push(`视觉素材缓存写入失败：${safeAssocReason(e, "数据库写入异常")}`);
        }
      }

      // 第二层：按类型组装精确提示词（关系优先，不锁风格）。
      const scene = metaPayload.scene;
      const vocab = metaPayload.vocab;
      const prompt = input.type === "scene"
        ? [
            "One single coherent editorial illustration showing this exact scene:",
            scene.conceptEn,
            `Must-include elements: ${scene.elementsEn.join("; ")}.`,
            `The composition MUST visually express these relationships: ${scene.relationsEn.join("; ")}.`,
            "Flat modern editorial illustration, clear visual hierarchy, muted warm palette, clean shapes, generous negative space, absolutely no text or letters, no watermark.",
          ].join(" ")
        : [
            "A clean labeled concept-map diagram (mind map) on plain paper-white background.",
            `Nodes (draw each as a small rounded box with this exact English label): ${vocab.terms.map((t) => t.en).join("; ")}.`,
            `Edges (draw arrows with these exact relation labels): ${vocab.links.map((l) => `${l.from} --${l.relation}--> ${l.to}`).join("; ")}.`,
            "Every node label and every edge label must be rendered as legible short English text. Minimal flat design, black ink lines, one accent color for edge labels, no decoration, no watermark.",
          ].join(" ");

      let imageResolved: ResolvedBinding | null = null;
      try {
        imageResolved = await resolveBinding("default_image", "image", uid);
      } catch (e) {
        return fail("image_generate", `绘图画布路由解析失败：${safeAssocReason(e, "绑定解析异常")}`);
      }
      if (!imageResolved) {
        return fail("image_generate", "未配置可用的 default_image 绘图渠道，请先在设置中心绑定个人绘图渠道");
      }
      routes.image = routeOf(imageResolved);
      // 只记录渠道 ID、名称、模型与来源，不记录密钥、提示词或图片内容。
      console.log(
        `[assocImage] ${input.kind}/${input.refId}/${input.type} ` +
        `meta=${routes.assocMeta ? `${routes.assocMeta.source}:${routes.assocMeta.channelId}/${routes.assocMeta.model}` : "cache"} ` +
        `image=${routes.image.source}:${routes.image.channelId}/${routes.image.model}`,
      );

      const captionZh = input.type === "scene" ? scene.captionZh : vocab.captionZh;
      const links: AssocLink[] = input.type === "vocab"
        ? vocab.links.map((l) => ({ from: l.from, to: l.to, relation: l.relation, zh: l.zh }))
        : [];
      let material: Awaited<ReturnType<typeof materializeAssocImage>>;
      try {
        const img = await callImage(imageResolved.channel, imageResolved.model, prompt);
        material = await materializeAssocImage(img);
      } catch (e) {
        return fail("image_generate", safeAssocReason(e, "绘图渠道调用失败"), imageResolved);
      }
      const dataUrl = assocDataUrl(material);

      // 文件落盘与 DB 引用写入同属 cache_write；失败仍返回已生成图片，绝不吞图。
      try {
        const stored = await saveAssocImage(material);
        await db.insert(analyses).values({
          source: input.kind,
          passageId: input.refId,
          payload: { kind: imgKey, ...stored, captionZh, links },
          modelUsed: imgKey,
        });
      } catch (e) {
        cacheWarnings.push(`图片缓存写入失败：${safeAssocReason(e, "存储写入异常")}`);
      }
      return assocResult({
        image: dataUrl,
        cached: false,
        stage: cacheWarnings.length ? "cache_write" : null,
        reason: cacheWarnings.length ? cacheWarnings.join("；") : null,
        channelName: imageResolved.channel.name,
        model: imageResolved.model,
        captionZh,
        links,
        routes,
        sizeBytes: material.bytes.length,
      });
    }),
});

const ASSOC_META_FALLBACK = `你是考研英语阅读的教学设计师，擅长"以图助记"。给定一篇考研阅读文章，提炼两份视觉联想素材。
输出 JSON：
{
  "scene": {
    "conceptEn": "一个能概括全文局面的具象场景（<=25 个英文单词，必须具体可视：谁、在什么环境、做什么、冲突是什么；禁止抽象口号）",
    "elementsEn": ["3-6 个关键视觉元素，各 <=5 个英文单词"],
    "relationsEn": ["元素之间的相互作用，各 <=10 个英文单词，如 'A drives B'、'A contrasts with B'、'A undermines B'"],
    "captionZh": "这幅图与全文的对应关系（中文，60字内，点明每个元素对应文中什么）"
  },
  "vocab": {
    "terms": [{"en": "文中最能串联主旨的实词/术语（1-3 个英文单词，照抄原文拼写）", "zh": "中文释义"}],
    "links": [{"from": "某 terms.en", "to": "某 terms.en", "relation": "causes / contrasts / supports / exemplifies / undermines / leads to 之一", "zh": "关系中文说明（20字内）"}],
    "captionZh": "词汇连锁图导读（中文，60字内）"
  }
}
硬性规则：
- terms 6-10 个，按对主旨的重要性排序；专有名词/核心概念优先。
- links 5-9 条，from 与 to 必须与某个 terms.en 逐字相同；关系必须忠实于原文论证，禁止编造原文没有的因果。
- 所有英文标签必须短到能画进图里；中文部分面向零基础学习者。`;
