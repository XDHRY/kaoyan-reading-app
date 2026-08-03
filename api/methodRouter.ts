import { z } from "zod";
import { and, asc, desc, eq } from "drizzle-orm";
import { createRouter, publicQuery, privateQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { methodClauses, sentenceAnalyses, analyses } from "@db/schema";
import { callChat, callImage, resolveBinding } from "./channelRouter";
import { buildMethodContext } from "./lib/methodKnowledge";
import { loadContent } from "./lib/agentCore";

const SENTENCE_PARSE_FALLBACK = `你是考研英语长难句拆解教练。严格按“三步拆分法”拆解给定句子：
第一步：标点断开（逗号/分号/冒号/破折号切意群）；
第二步：复合句断开（并列句在并列连词处断；从句从引导词到下一个谓语前）；
第三步：主干与修饰断开（从介词/形容词/非谓语开始到名词结束是修饰，其余是主干）。
输出 JSON：{
  "segments": [{"text": "片段原文", "role": "主干/从句/并列/修饰/插入", "zh": "该片段汉语翻译"}],
  "skeleton": "句子主干原文（主谓宾）",
  "skeletonZh": "主干汉语翻译",
  "fullZh": "全句通顺汉语翻译",
  "grammar": [{"point": "语法点（如定语从句/同位语/非谓语）", "explain": "零基础能懂的中文解释（50字内）"}],
  "steps": ["第一步怎么断的（中文）", "第二步", "第三步"]
}
规则：所有英文术语必须附中文翻译，如 attributive clause（定语从句）。面向零基础学习者。`;

const kindEnum = z.enum(["exam", "generated"]).default("exam");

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
        })
        .onDuplicateKeyUpdate({ set: { payload, sentence: input.sentence, modelUsed: result.model } });
      return { analysis: payload, model: result.model, cached: false };
    }),

  /** 篇章结构图：AI 绘图生成水墨结构示意，按篇章缓存；绘图渠道不可用时静默降级；真题/生成题通用 */
  structureImage: privateQuery
    .input(z.object({ kind: kindEnum, refId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const cached = await db.query.analyses.findFirst({
        where: and(
          eq(analyses.source, input.kind),
          eq(analyses.passageId, input.refId),
          eq(analyses.modelUsed, "structure-image"),
        ),
      });
      if (cached) {
        const p = cached.payload as { image?: string };
        if (p.image) return { image: p.image, cached: true };
      }
      const content = await loadContent(input.kind, input.refId);

      // 用最近的结构分析结果提炼绘图提示；没有则用段落数兜底
      const latest = await db.query.analyses.findFirst({
        where: and(eq(analyses.source, input.kind), eq(analyses.passageId, input.refId)),
        orderBy: desc(analyses.createdAt),
      });
      const struct = (latest?.payload ?? {}) as { structure?: { pattern?: string; paragraphs?: { no: number; role: string }[] } };
      const paraCount = content.paragraphs.length;
      const roles = struct.structure?.paragraphs?.map((p) => `Para ${p.no}: ${p.role}`).join("; ") ?? "";
      const prompt = [
        "Minimalist Chinese ink-wash diagram on rice paper, vertical flow chart of an English argumentative essay structure.",
        `The essay has ${paraCount} paragraphs. Pattern: ${struct.structure?.pattern ?? "argumentation"}.`,
        roles ? `Paragraph roles: ${roles}.` : "",
        "Draw 5-7 small rectangular nodes connected by brush-stroke arrows, each node labeled with a short English phrase (e.g. 'Phenomenon', 'Cause', 'Example', 'Contrast', 'Conclusion').",
        "Sumi-e style, black ink with a single vermilion seal stamp in the corner, generous negative space, no photorealism, no English sentences longer than 3 words.",
      ].join(" ");

      const resolved = await resolveBinding("default_image", "image", ctx.user?.id);
      if (!resolved) return { image: null, reason: "未配置绘图渠道" };
      try {
        const img = await callImage(resolved.channel, resolved.model, prompt);
        const dataUrl = img.b64 ? `data:image/png;base64,${img.b64}` : img.url ? img.url : null;
        if (dataUrl) {
          await db.insert(analyses).values({
            source: input.kind,
            passageId: input.refId,
            payload: { kind: "structure-image", image: dataUrl },
            modelUsed: "structure-image",
          });
        }
        return { image: dataUrl, cached: false };
      } catch (e) {
        return { image: null, reason: e instanceof Error ? e.message.slice(0, 120) : "绘图失败" };
      }
    }),
});
