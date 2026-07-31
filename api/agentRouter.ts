import { z } from "zod";
import { and, eq, asc, desc, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, publicQuery, privateQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { passages, questions, analyses, practiceRecords, generatedSets, wrongItems, pipelineJobs, siteSettings } from "@db/schema";
import { callChat, resolveBinding } from "./channelRouter";
import { getActivePrompt } from "./contentRouter";
import { buildMethodContext } from "./lib/methodKnowledge";
import { runPipelineJob } from "./lib/pipelineRunner";
import { loadContent, normalizeGenerated } from "./lib/agentCore";
import type { ChatMessage } from "./llm/client";

/** 从审题结果提取题型集合，用于知识引擎精准装配 */
function extractQTypes(questionAnalysis: Record<string, unknown>[]): string[] {
  return Array.from(
    new Set(
      questionAnalysis
        .map((i) => String((i as { qType?: string }).qType ?? ""))
        .filter((t) => t && t !== "unknown"),
    ),
  );
}

/** 让模型只输出 JSON，并容错解析 */
async function chatJson<T>(
  role: string,
  system: string,
  user: string,
  opts: { maxTokens?: number; userId?: number } = {},
): Promise<{ data: T; model: string }> {
  const resolved = await resolveBinding(role, "chat", opts.userId);
  if (!resolved) throw new Error(`角色 ${role} 没有可用的渠道绑定，请到设置中心配置`);
  const messages: ChatMessage[] = [
    { role: "system", content: system + "\n\n只输出合法 JSON，不要输出任何其他文字、解释或代码块标记。" },
    { role: "user", content: user },
  ];
  const result = await callChat(resolved.channel, resolved.model, messages, {
    maxTokens: opts.maxTokens ?? 8192,
    reasoningEffort: resolved.reasoningEffort,
  });
  const text = result.content.trim().replace(/^```(?:json)?|```$/g, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error(`模型未返回 JSON（原始输出前200字）：${text.slice(0, 200) || "（空）"}`);
  }
  try {
    return { data: JSON.parse(text.slice(start, end + 1)) as T, model: result.model };
  } catch {
    throw new Error(`模型返回的 JSON 无法解析（片段）：${text.slice(start, start + 200)}`);
  }
}

async function promptOf(role: string, fallback: string, userId?: number): Promise<string> {
  return (await getActivePrompt(role, userId)) ?? fallback;
}



function passageText(p: typeof passages.$inferSelect): string {
  return p.paragraphs.map((para, i) => `[第${i + 1}段] ${para}`).join("\n\n");
}

async function loadPassage(id: number) {
  const db = getDb();
  const passage = await db.query.passages.findFirst({ where: eq(passages.id, id) });
  if (!passage) throw new Error("真题不存在");
  const qs = await db.select().from(questions).where(eq(questions.passageId, id)).orderBy(asc(questions.qNo));
  return { passage, questions: qs };
}

const FALLBACK_PROMPTS: Record<string, string> = {
  agent_structure: `你是考研英语阅读的结构分析师。任务：分析给定考研英语一阅读文章的行文结构与写作思路。
输出 JSON：{
  "pattern": "篇章模式（对比论证/举例论证/原因分析/引用论证之一，附中文解释）",
  "gist": "全文主旨一句话（中文）",
  "paragraphs": [{"no": 段落号, "role": "该段在全文中的作用（中文）", "topic": "该段主旨（中文）", "keySentence": "段落主旨句原文"}],
  "logicFlow": "段落之间的逻辑推进（中文，200字内）"
}
规则：所有英文术语必须附中文翻译，如 transition（转折）。`,
  agent_question: `你是考研英语阅读的审题官。任务：对每道题执行"读题3Q"——Q1判题型（依据题型标志词）、Q2翻译题干（题目问什么）、Q3确定定位词（3排除原则：排除题型标志词、虚词、提问部分；时间/数字/人名/地名/组织保留）。
题型只从八种中选：example（例证题）/attitude（态度题）/vocab（语义题）/cause（因果题）/viewpoint（观点题）/detail（细节题）/infer（推断题）/main（主旨题）。
输出 JSON：{"items": [{"qNo": 题号, "qType": "八选一英文标识", "qTypeZh": "中文题型名", "marker": "题型标志词原文", "stemZh": "题干汉语翻译", "locators": ["定位词"], "reasoning": "判定依据（中文，80字内）"}]}`,
  agent_locator: `你是考研英语阅读的定位官。任务：根据审题结果在原文中定位。
原则：题文同序；以句子为单位找定位词；定位词有四种改写（同根改写/同义改写/全拼缩写/同类改写）。
按题型固定解题范围：例证题看例子范围前后句；语义题看定位句及线索句；观点题看人物引言；因果题看因果所在句；态度题看定位句或N+1句；细节题本句优先；主旨题看N+1句（各段首句+末段尾句）。
输出 JSON：{"items": [{"qNo": 题号, "paraNo": 定位段落号, "sentence": "定位句原文", "sentenceZh": "定位句汉语翻译", "scope": "最大解题范围说明（中文）", "rewriteForm": "定位词改写形式"}]}`,
  agent_solver: `你是考研英语阅读的解题官。任务：在解题范围内对比四个选项，给出答案。
方法：先用易错对比点（因果/否定/时间/比较级/最高级/方向趋势/情感正负/静动态/人物身份/金钱线索）排除；再用成分优先级（主语＞谓语＞宾语＞修饰）比对。
正确项特征优先级：同义改写＞概括总结＞逻辑反向＞中心主旨词保底。
错误项类型：正反混淆/偷换概念/答非所问/无中生有/过于绝对。
每题必须注明你应用了知识库中的哪些方法条款："methodRefs": [{"clauseId": "条款标识（知识库中〔〕内的ID，如 O-wrong-reverse、L-turn、T-example-solve）", "title": "条款名", "applied": "本题如何应用该条款（中文，40字内）"}]，至少 1 条、至多 3 条，必须真实对应你的解题过程。
输出 JSON：{"items": [{"qNo": 题号, "answer": "A/B/C/D", "answerFeature": "正确项特征（同义改写等）", "answerZh": "正确选项汉语翻译", "evidence": "原文证据句", "evidenceZh": "证据句汉语翻译", "methodRefs": [{"clauseId": "", "title": "", "applied": ""}], "options": [{"label": "A", "verdict": "对/错", "flawType": "错误类型或空", "analysis": "逐项分析（中文，60字内）"}], "reasoning": "解题完整思路（中文，150字内）"}]}`,
  agent_reviewer: `你是考研英语阅读的校验官。任务：复核审题、定位、解题三个环节。
检查点：1) 题型判定是否符合标志词；2) 定位句是否与题干真正对应、范围是否符合题型规则；3) 答案在原文是否有明确证据；4) 干扰项分析是否成立；5) 中文讲解部分零基础小白能否看懂。
注意：定位词、题型标志词、定位句本身必须是英文原文，这是规则，不得以此为由打回。只有"讲解性文字"里的英文术语才要求附中文翻译。
输出 JSON：{"pass": true或false, "issues": [{"qNo": 题号或0, "stage": "question/locate/solve", "problem": "问题描述", "fix": "修正建议"}], "comment": "总评（中文，100字内）"}
标准严格：证据不足、方法用错、小白看不懂，都必须打回。`,
  agent_generator: `你是考研英语阅读的命题官。任务：仿考研英语一阅读风格命题。
要求：文章450词左右，题材风格贴近真题（社会科学/科技/经济/文化评论），论证结构清晰；5道题覆盖至少3种题型；干扰项按真题套路设计（正反混淆/偷换概念/答非所问/无中生有/过于绝对）。
输出 JSON：{"title": "话题（中文）", "paragraphs": ["段落1", "..."], "questions": [{"qNo": 1, "stem": "题干", "qType": "题型英文标识", "options": ["A...", "B...", "C...", "D..."], "answer": "A", "design": "出题思路与干扰项设计说明（中文）"}], "glossary": [{"en": "重点单词", "zh": "汉语翻译"}]}
规则：glossary 必须覆盖文中全部超纲词，全部英汉对照。`,
};

const MAX_RETRY = 2;

export const agentRouter = createRouter({
  /** 启动解析任务（后台执行，立即返回任务号；同一用户同篇未完成任务复用） */
  startPipeline: privateQuery
    .input(
      z.object({
        kind: z.enum(["exam", "generated"]).default("exam"),
        refId: z.number(),
        answers: z.record(z.string(), z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      const running = await db.query.pipelineJobs.findFirst({
        where: and(
          eq(pipelineJobs.userId, ctx.user.id),
          eq(pipelineJobs.kind, input.kind),
          eq(pipelineJobs.refId, input.refId),
          eq(pipelineJobs.status, "running"),
        ),
      });
      if (running) return { jobId: running.id, reused: true };
      const [{ id }] = await db
        .insert(pipelineJobs)
        .values({
          userId: ctx.user.id,
          kind: input.kind,
          refId: input.refId,
          stages: [],
          payload: {},
          answers: input.answers ?? null,
        })
        .$returningId();
      void runPipelineJob(id);
      return { jobId: id, reused: false };
    }),

  /** 轮询任务状态（本人或管理员可见） */
  pipelineStatus: privateQuery.input(z.object({ id: z.number() })).query(async ({ ctx, input }) => {
    const db = getDb();
    const job = await db.query.pipelineJobs.findFirst({ where: eq(pipelineJobs.id, input.id) });
    if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "任务不存在" });
    if (job.userId !== ctx.user.id && ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "无权查看该任务" });
    }
    return job;
  }),

  /** 查找本人在某内容上的最新任务（页面刷新/切换后恢复解析进度用） */
  activeJob: privateQuery
    .input(z.object({ kind: z.enum(["exam", "generated"]).default("exam"), refId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = getDb();
      const job = await db.query.pipelineJobs.findFirst({
        where: and(
          eq(pipelineJobs.userId, ctx.user.id),
          eq(pipelineJobs.kind, input.kind),
          eq(pipelineJobs.refId, input.refId),
        ),
        orderBy: desc(pipelineJobs.id),
      });
      if (!job) return null;
      return { id: job.id, status: job.status };
    }),

  /** 个人偏好：解析面板默认折叠/展开等（存 site_settings，键带用户前缀） */
  getPref: privateQuery.input(z.object({ key: z.string().max(64) })).query(async ({ ctx, input }) => {
    const db = getDb();
    const row = await db.query.siteSettings.findFirst({ where: eq(siteSettings.k, `u${ctx.user.id}:${input.key}`) });
    return { value: row?.v ?? null };
  }),
  setPref: privateQuery
    .input(z.object({ key: z.string().max(64), value: z.string().max(255) }))
    .mutation(async ({ ctx, input }) => {
      const db = getDb();
      await db
        .insert(siteSettings)
        .values({ k: `u${ctx.user.id}:${input.key}`, v: input.value })
        .onDuplicateKeyUpdate({ set: { v: input.value } });
      return { ok: true };
    }),

  /** 学习档案：本人全部练习记录（附带内容标题与解析任务号） */
  history: privateQuery.query(async ({ ctx }) => {
    const db = getDb();
    const records = await db
      .select()
      .from(practiceRecords)
      .where(eq(practiceRecords.userId, ctx.user.id))
      .orderBy(desc(practiceRecords.createdAt));
    const examIds = [...new Set(records.filter((r) => r.source === "exam").map((r) => r.passageId))];
    const genIds = [...new Set(records.filter((r) => r.source === "generated").map((r) => r.passageId))];
    const examRows = examIds.length
      ? await db.select().from(passages).where(inArray(passages.id, examIds))
      : [];
    const genRows = genIds.length
      ? await db.select().from(generatedSets).where(inArray(generatedSets.id, genIds))
      : [];
    const examMap = new Map(examRows.map((p) => [p.id, `${p.year} 年 Text${p.textNo}`]));
    const genMap = new Map(genRows.map((g) => [g.id, `AI 生成 · ${g.topic}`]));
    // 每篇内容最近一次已完成的解析任务（供回看完整解析）
    const jobs = await db
      .select()
      .from(pipelineJobs)
      .where(and(eq(pipelineJobs.userId, ctx.user.id), eq(pipelineJobs.status, "done")))
      .orderBy(desc(pipelineJobs.id));
    const latestJob = new Map<string, number>();
    for (const j of jobs) {
      const key = `${j.kind}:${j.refId}`;
      if (!latestJob.has(key)) latestJob.set(key, j.id);
    }
    return records.map((r) => {
      const total = r.verdicts ? Object.keys(r.verdicts).length : 0;
      const correct = r.verdicts ? Object.values(r.verdicts).filter(Boolean).length : 0;
      return {
        id: r.id,
        source: r.source,
        refId: r.passageId,
        title: r.source === "exam" ? (examMap.get(r.passageId) ?? `真题 #${r.passageId}`) : (genMap.get(r.passageId) ?? `生成题 #${r.passageId}`),
        answers: r.answers,
        verdicts: r.verdicts,
        total,
        correct,
        durationSec: r.durationSec,
        createdAt: r.createdAt,
        jobId: latestJob.get(`${r.source}:${r.passageId}`) ?? null,
      };
    });
  }),

  /** 从断点重试（已完成的阶段自动跳过） */
  retryPipeline: privateQuery.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
    const db = getDb();
    const job = await db.query.pipelineJobs.findFirst({ where: eq(pipelineJobs.id, input.id) });
    if (!job) throw new TRPCError({ code: "NOT_FOUND", message: "任务不存在" });
    if (job.userId !== ctx.user.id && ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "无权操作该任务" });
    }
    if (job.status === "running") return { ok: true, already: true };
    // 失败的阶段重置为 pending，payload 中已有产物会被执行器跳过
    const stages = job.stages.map((s) =>
      s.status === "error" ? { ...s, status: "pending" as const, error: undefined } : s,
    );
    await db
      .update(pipelineJobs)
      .set({ status: "running", errorMsg: "", stages })
      .where(eq(pipelineJobs.id, job.id));
    void runPipelineJob(job.id);
    return { ok: true };
  }),

  /** A1 结构分析 */
  analyzeStructure: publicQuery
    .input(z.object({ passageId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const { passage } = await loadPassage(input.passageId);
      const uid = ctx.user?.id;
      const system =
        (await promptOf("agent_structure", FALLBACK_PROMPTS.agent_structure, uid)) +
        (await buildMethodContext("agent_structure"));
      const { data, model } = await chatJson<Record<string, unknown>>(
        "agent_structure",
        system,
        passageText(passage),
        { userId: uid },
      );
      return { structure: data, model };
    }),

  /** A2 审题（一次审全部题） */
  analyzeQuestions: publicQuery
    .input(z.object({ passageId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const { passage, questions: qs } = await loadPassage(input.passageId);
      const uid = ctx.user?.id;
      const system =
        (await promptOf("agent_question", FALLBACK_PROMPTS.agent_question, uid)) +
        (await buildMethodContext("agent_question"));
      const qText = qs
        .map((q) => `第${q.qNo}题：${q.stem}\n选项：${q.options.map((o, i) => `${"ABCD"[i]}. ${o}`).join(" / ")}`)
        .join("\n\n");
      const { data, model } = await chatJson<{ items: unknown[] }>(
        "agent_question",
        system,
        `文章：\n${passageText(passage)}\n\n题目：\n${qText}`,
        { userId: uid },
      );
      return { items: data.items, model };
    }),

  /** A3 定位 */
  locate: publicQuery
    .input(z.object({ passageId: z.number(), questionAnalysis: z.array(z.record(z.string(), z.unknown())) }))
    .mutation(async ({ ctx, input }) => {
      const { passage } = await loadPassage(input.passageId);
      const uid = ctx.user?.id;
      const system =
        (await promptOf("agent_locator", FALLBACK_PROMPTS.agent_locator, uid)) +
        (await buildMethodContext("agent_locator", extractQTypes(input.questionAnalysis)));
      const { data, model } = await chatJson<{ items: unknown[] }>(
        "agent_locator",
        system,
        `文章：\n${passageText(passage)}\n\n审题结果：\n${JSON.stringify(input.questionAnalysis, null, 2)}`,
        { userId: uid },
      );
      return { items: data.items, model };
    }),

  /** A4 解题 + A5 校验（打回最多重跑 2 次） */
  solve: publicQuery
    .input(
      z.object({
        passageId: z.number(),
        questionAnalysis: z.array(z.record(z.string(), z.unknown())),
        locateResult: z.array(z.record(z.string(), z.unknown())),
        structure: z.record(z.string(), z.unknown()).optional(),
        userAnswers: z.record(z.string(), z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { passage, questions: qs } = await loadPassage(input.passageId);
      const uid = ctx.user?.id;
      const qTypes = extractQTypes(input.questionAnalysis);
      const solverSystem =
        (await promptOf("agent_solver", FALLBACK_PROMPTS.agent_solver, uid)) +
        (await buildMethodContext("agent_solver", qTypes));
      const reviewerSystem =
        (await promptOf("agent_reviewer", FALLBACK_PROMPTS.agent_reviewer, uid)) +
        (await buildMethodContext("agent_reviewer"));
      const qText = qs
        .map((q) => `第${q.qNo}题：${q.stem}\n${q.options.map((o, i) => `${"ABCD"[i]}. ${o}`).join("\n")}`)
        .join("\n\n");
      const baseUser = `文章：\n${passageText(passage)}\n\n题目：\n${qText}\n\n审题结果：\n${JSON.stringify(input.questionAnalysis)}\n\n定位结果：\n${JSON.stringify(input.locateResult)}`;

      let solveData: { items: unknown[] } | null = null;
      let reviewData: Record<string, unknown> = { pass: true, issues: [], comment: "" };
      const trace: { stage: string; ok: boolean; note: string }[] = [];
      let lastModel = "";
      let fixNote = "";

      for (let attempt = 0; attempt <= MAX_RETRY; attempt++) {
        const solved = await chatJson<{ items: unknown[] }>(
          "agent_solver",
          solverSystem,
          baseUser + fixNote,
          { maxTokens: 16384, userId: uid },
        );
        solveData = solved.data;
        lastModel = solved.model;
        trace.push({ stage: "solve", ok: true, note: attempt === 0 ? "首次解题" : `第${attempt}次打回重解` });

        const reviewed = await chatJson<Record<string, unknown>>(
          "agent_reviewer",
          reviewerSystem,
          `文章：\n${passageText(passage)}\n\n题目：\n${qText}\n\n审题：\n${JSON.stringify(input.questionAnalysis)}\n\n定位：\n${JSON.stringify(input.locateResult)}\n\n解题：\n${JSON.stringify(solveData)}`,
          { maxTokens: 16384 },
        );
        reviewData = reviewed.data;
        const pass = reviewData.pass === true;
        trace.push({
          stage: "review",
          ok: pass,
          note: pass ? "校验通过" : `校验打回：${JSON.stringify(reviewData.issues ?? []).slice(0, 200)}`,
        });
        if (pass) break;
        fixNote = `\n\n校验官打回意见（请修正后重新解题）：\n${JSON.stringify(reviewData.issues ?? [])}`;
      }

      // 用户答案对错判定
      const verdicts: Record<string, boolean> = {};
      if (input.userAnswers && solveData) {
        for (const item of solveData.items as { qNo: number; answer: string }[]) {
          const q = qs.find((x) => x.qNo === item.qNo);
          if (q && input.userAnswers[String(q.id)]) {
            verdicts[String(q.id)] = input.userAnswers[String(q.id)] === item.answer;
          }
        }
      }

      return {
        solved: solveData?.items ?? [],
        review: reviewData,
        trace,
        verdicts,
        model: lastModel,
      };
    }),

  /** 保存解析产物 + 做题记录（含错题自动入册；skipAnalysis=任务流已归档时跳过） */
  saveResult: publicQuery
    .input(
      z.object({
        kind: z.enum(["exam", "generated"]).default("exam"),
        passageId: z.number(),
        payload: z.record(z.string(), z.unknown()),
        modelUsed: z.string(),
        userId: z.number().optional(),
        answers: z.record(z.string(), z.string()).optional(),
        verdicts: z.record(z.string(), z.boolean()).optional(),
        solvedItems: z
          .array(z.object({ qNo: z.number(), answer: z.string(), qType: z.string().optional() }))
          .optional(),
        durationSec: z.number().optional(),
        skipAnalysis: z.boolean().default(false),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      if (!input.skipAnalysis) {
        await db.insert(analyses).values({
          source: input.kind,
          passageId: input.passageId,
          payload: input.payload,
          modelUsed: input.modelUsed,
        });
      }
      if (input.answers) {
        await db.insert(practiceRecords).values({
          userId: input.userId ?? null,
          source: input.kind,
          passageId: input.passageId,
          answers: input.answers,
          verdicts: input.verdicts ?? null,
          durationSec: input.durationSec ?? null,
        });
        // 错题自动入册（同一用户同一题只留最新一条；真题/生成题通用）
        if (input.userId && input.verdicts) {
          const content = await loadContent(input.kind, input.passageId);
          for (const q of content.questions) {
            const mine = input.answers[q.key];
            const ok = input.verdicts[q.key];
            if (!mine || ok !== false) continue;
            const solved = input.solvedItems?.find((s) => s.qNo === q.qNo);
            const correctAnswer = solved?.answer ?? q.answer ?? "";
            if (!correctAnswer) continue;
            const existing = await db.query.wrongItems.findFirst({
              where: (t, { and, eq: e, isNull }) =>
                input.kind === "exam"
                  ? and(e(t.userId, input.userId!), e(t.source, "exam"), e(t.questionId, Number(q.key)))
                  : and(
                      e(t.userId, input.userId!),
                      e(t.source, "generated"),
                      e(t.refId, input.passageId),
                      e(t.qNo, q.qNo),
                      isNull(t.questionId),
                    ),
            });
            if (existing) {
              await db
                .update(wrongItems)
                .set({ myAnswer: mine, correctAnswer, mastered: false, attempts: existing.attempts + 1 })
                .where(eq(wrongItems.id, existing.id));
            } else {
              await db.insert(wrongItems).values({
                userId: input.userId,
                source: input.kind,
                refId: input.passageId,
                questionId: input.kind === "exam" ? Number(q.key) : null,
                qNo: q.qNo,
                qType: q.qType,
                stem: q.stem,
                options: q.options,
                correctAnswer,
                myAnswer: mine,
              });
            }
          }
        }
      }
      return { ok: true };
    }),

  /** 历史解析列表（真题/生成题按 source 区分） */
  analysisList: publicQuery
    .input(z.object({ kind: z.enum(["exam", "generated"]).default("exam"), passageId: z.number() }))
    .query(async ({ input }) => {
      const db = getDb();
      return db
        .select()
        .from(analyses)
        .where(and(eq(analyses.source, input.kind), eq(analyses.passageId, input.passageId)))
        .orderBy(desc(analyses.createdAt));
    }),

  /** 学习统计（仪表盘 + 统计页四图） */
  stats: publicQuery.input(z.object({ userId: z.number().optional() }).optional()).query(async ({ input }) => {
    const db = getDb();
    const userId = input?.userId;
    const all = await db.select().from(practiceRecords).orderBy(desc(practiceRecords.createdAt));
    const records = userId ? all.filter((r) => r.userId === userId) : all;
    const examRecords = records.filter((r) => r.source === "exam");
    const allPassages = await db.select().from(passages);
    const doneSet = new Set(examRecords.map((r) => r.passageId));
    let correct = 0;
    let total = 0;
    for (const r of records) {
      if (!r.verdicts) continue;
      for (const v of Object.values(r.verdicts)) {
        total++;
        if (v) correct++;
      }
    }
    // 连续天数
    const days = new Set(records.map((r) => r.createdAt.toISOString().slice(0, 10)));
    let streak = 0;
    const today = new Date();
    for (;;) {
      const d = new Date(today.getTime() - streak * 86400000).toISOString().slice(0, 10);
      if (days.has(d)) streak++;
      else break;
    }
    const last = records[0] ?? null;

    // —— 趋势序列：按日期聚合正确率 ——
    const byDay = new Map<string, { c: number; t: number; durationSec: number; passages: Set<number> }>();
    for (const r of records) {
      const day = r.createdAt.toISOString().slice(0, 10);
      if (!byDay.has(day)) byDay.set(day, { c: 0, t: 0, durationSec: 0, passages: new Set() });
      const agg = byDay.get(day)!;
      agg.passages.add(r.passageId);
      agg.durationSec += r.durationSec ?? 0;
      if (r.verdicts) {
        for (const v of Object.values(r.verdicts)) {
          agg.t++;
          if (v) agg.c++;
        }
      }
    }
    const trend = Array.from(byDay.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([day, a]) => ({ day, accuracy: a.t > 0 ? Math.round((a.c / a.t) * 100) : 0, questions: a.t }));
    const calendar = Array.from(byDay.entries()).map(([day, a]) => ({
      day,
      passages: a.passages.size,
      minutes: Math.round(a.durationSec / 60),
    }));

    // —— 八题型掌握矩阵 ——
    const qs = await db.select().from(questions);
    const qTypeById = new Map(qs.map((q) => [q.id, q.qType]));
    const typeAgg = new Map<string, { c: number; t: number }>();
    for (const r of records) {
      if (!r.verdicts) continue;
      for (const [qid, v] of Object.entries(r.verdicts)) {
        const qt = qTypeById.get(Number(qid)) ?? "unknown";
        if (!typeAgg.has(qt)) typeAgg.set(qt, { c: 0, t: 0 });
        const a = typeAgg.get(qt)!;
        a.t++;
        if (v) a.c++;
      }
    }
    const byType = Array.from(typeAgg.entries()).map(([qType, a]) => ({
      qType,
      total: a.t,
      accuracy: a.t > 0 ? Math.round((a.c / a.t) * 100) : 0,
    }));

    // —— 17 年进度矩阵 ——
    const yearMap = new Map<number, { done: Set<number>; c: number; t: number }>();
    for (const p of allPassages) {
      if (!yearMap.has(p.year)) yearMap.set(p.year, { done: new Set(), c: 0, t: 0 });
    }
    for (const r of examRecords) {
      const p = allPassages.find((x) => x.id === r.passageId);
      if (!p) continue;
      const agg = yearMap.get(p.year)!;
      agg.done.add(r.passageId);
      if (r.verdicts) {
        for (const v of Object.values(r.verdicts)) {
          agg.t++;
          if (v) agg.c++;
        }
      }
    }
    const byYear = Array.from(yearMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, a]) => ({
        year,
        done: a.done.size,
        accuracy: a.t > 0 ? Math.round((a.c / a.t) * 100) : 0,
      }));

    // 错题掌握情况
    const wrongs = userId
      ? await db.select().from(wrongItems).where(eq(wrongItems.userId, userId))
      : [];
    const wrongOpen = wrongs.filter((w) => !w.mastered).length;

    return {
      totalPassages: allPassages.length,
      donePassages: doneSet.size,
      totalQuestions: total,
      correctQuestions: correct,
      accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
      streak,
      lastPassageId: last?.passageId ?? null,
      lastAt: last?.createdAt ?? null,
      trend,
      calendar,
      byType,
      byYear,
      wrongOpen,
      wrongTotal: wrongs.length,
    };
  }),

  /** 做题记录（按篇章） */
  recordsByPassage: publicQuery.input(z.object({ passageId: z.number() })).query(async ({ input }) => {
    const db = getDb();
    return db
      .select()
      .from(practiceRecords)
      .where(eq(practiceRecords.passageId, input.passageId))
      .orderBy(desc(practiceRecords.createdAt));
  }),

  /** A6 AI 命题 */
  generate: publicQuery
    .input(
      z.object({
        topic: z.string().min(1),
        difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
        focusTypes: z.array(z.string()).default([]),
        userId: z.number().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const uid = ctx.user?.id;
      const system = await promptOf("agent_generator", FALLBACK_PROMPTS.agent_generator, uid);
      const methodology = await buildMethodContext("agent_generator", input.focusTypes);
      const difficultyZh = { easy: "偏简单（词汇友好）", medium: "标准考研难度", hard: "偏难（长难句多）" }[input.difficulty];
      const { data: rawData, model } = await chatJson<Record<string, unknown>>(
        "agent_generator",
        system,
        `话题：${input.topic}\n难度：${difficultyZh}\n${input.focusTypes.length ? `重点题型：${input.focusTypes.join("、")}` : ""}\n\n方法论参考：\n${methodology}`,
        { maxTokens: 16384, userId: uid },
      );
      const data = normalizeGenerated(rawData);
      const db = getDb();
      const [{ id }] = await db
        .insert(generatedSets)
        .values({ topic: input.topic, difficulty: input.difficulty, payload: data, modelUsed: model, userId: input.userId ?? null })
        .$returningId();
      return { id, set: data, model };
    }),

  /** 生成题练习判分：本地即时判分 + 错题入册 */
  generatedPractice: publicQuery
    .input(
      z.object({
        generatedId: z.number(),
        userId: z.number().optional(),
        answers: z.record(z.string(), z.string()),
        durationSec: z.number().optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const db = getDb();
      const set = await db.query.generatedSets.findFirst({ where: eq(generatedSets.id, input.generatedId) });
      if (!set) throw new Error("生成题不存在");
      const qs = (normalizeGenerated(set.payload as Record<string, unknown>).questions ?? []) as {
        qNo: number; stem: string; qType: string; options: string[]; answer: string; design?: string;
      }[];
      const verdicts: Record<string, boolean> = {};
      let correctCount = 0;
      for (const q of qs) {
        const mine = input.answers[String(q.qNo)];
        const ok = mine === q.answer;
        verdicts[String(q.qNo)] = ok;
        if (ok) correctCount++;
        // 错题入册
        if (!ok && mine && input.userId) {
          await db.insert(wrongItems).values({
            userId: input.userId,
            source: "generated",
            refId: input.generatedId,
            questionId: null,
            qNo: q.qNo,
            qType: q.qType ?? "unknown",
            stem: q.stem,
            options: q.options,
            correctAnswer: q.answer,
            myAnswer: mine,
          });
        }
      }
      await db.insert(practiceRecords).values({
        userId: input.userId ?? null,
        source: "generated",
        passageId: input.generatedId,
        answers: input.answers,
        verdicts,
        durationSec: input.durationSec ?? null,
      });
      return {
        verdicts,
        score: correctCount,
        total: qs.length,
        answerKey: qs.map((q) => ({ qNo: q.qNo, answer: q.answer, design: q.design ?? "" })),
      };
    }),

  /** 已生成题目列表 */
  generatedList: publicQuery.query(async () => {
    const db = getDb();
    const rows = await db.select().from(generatedSets).orderBy(desc(generatedSets.createdAt));
    return rows.map((r) => ({
      id: r.id,
      topic: r.topic,
      difficulty: r.difficulty,
      modelUsed: r.modelUsed,
      createdAt: r.createdAt,
    }));
  }),
  generatedDetail: publicQuery.input(z.object({ id: z.number() })).query(async ({ input }) => {
    const db = getDb();
    return db.query.generatedSets.findFirst({ where: eq(generatedSets.id, input.id) });
  }),
});
