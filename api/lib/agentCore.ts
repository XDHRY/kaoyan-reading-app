import { asc, eq } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { passages, questions, generatedSets } from "@db/schema";
import { callChat, resolveBinding } from "../channelRouter";
import { getActivePrompt } from "../contentRouter";
import type { ChatMessage } from "../llm/client";

/** 统一内容抽象：真题 或 AI 生成题 */
export interface ContentPack {
  paragraphs: string[];
  questions: {
    /** 真题为 question.id；生成题用 `g${qNo}` */
    key: string;
    qNo: number;
    stem: string;
    qType: string;
    options: string[];
    answer: string | null;
  }[];
  title: string;
}

export async function loadContent(kind: "exam" | "generated", refId: number): Promise<ContentPack> {
  const db = getDb();
  if (kind === "exam") {
    const passage = await db.query.passages.findFirst({ where: eq(passages.id, refId) });
    if (!passage) throw new Error("真题不存在");
    const qs = await db.select().from(questions).where(eq(questions.passageId, refId)).orderBy(asc(questions.qNo));
    return {
      paragraphs: passage.paragraphs,
      questions: qs.map((q) => ({
        key: String(q.id), qNo: q.qNo, stem: q.stem, qType: q.qType, options: q.options, answer: q.answer ?? null,
      })),
      title: `${passage.year} 年 Text${passage.textNo}`,
    };
  }
  const set = await db.query.generatedSets.findFirst({ where: eq(generatedSets.id, refId) });
  if (!set) throw new Error("生成题不存在");
  const p = normalizeGenerated(set.payload as Record<string, unknown>);
  return {
    paragraphs: p.paragraphs as string[],
    questions: (p.questions as { qNo: number; stem: string; qType: string; options: string[]; answer: string }[]).map((q) => ({
      key: `g${q.qNo}`, qNo: q.qNo, stem: q.stem, qType: q.qType, options: q.options, answer: q.answer || null,
    })),
    title: `AI 生成 · ${(p.title as string) || set.topic}`,
  };
}

/**
 * 清洗命题官输出：段落/题干强制为字符串，选项剥掉字母前缀，
 * 题号去重重排为 1..5，剔除缺题干/缺选项/缺答案的残题，glossary 英汉成对。
 * 模型的任何小任性都在这里被拦住，下游永远拿到干净结构。
 */
export function normalizeGenerated(raw: Record<string, unknown>): Record<string, unknown> {
  const paragraphs = Array.isArray(raw.paragraphs)
    ? raw.paragraphs.map((s) => String(s ?? "").trim()).filter(Boolean)
    : [];
  const answerLetter = (v: unknown): string => {
    const m = String(v ?? "").trim().toUpperCase().match(/[A-D]/);
    return m ? m[0] : "";
  };
  const cleanOptions = (v: unknown): string[] =>
    Array.isArray(v)
      ? v.map((o) => String(o ?? "").replace(/^\s*[A-D]\s*[.、．)]\s*/i, "").trim()).filter(Boolean)
      : [];
  const seen = new Set<number>();
  const questions = (Array.isArray(raw.questions) ? raw.questions : [])
    .map((q, i) => {
      const it = (q ?? {}) as Record<string, unknown>;
      return {
        qNo: Number(it.qNo) || i + 1,
        stem: String(it.stem ?? "").trim(),
        qType: String(it.qType ?? "unknown").trim() || "unknown",
        options: cleanOptions(it.options),
        answer: answerLetter(it.answer),
        design: String(it.design ?? "").trim(),
      };
    })
    .filter((q) => {
      if (!q.stem || q.options.length < 2 || !q.answer || seen.has(q.qNo)) return false;
      seen.add(q.qNo);
      return true;
    })
    .slice(0, 5)
    .map((q, i) => ({ ...q, qNo: i + 1 }));
  const glossary = (Array.isArray(raw.glossary) ? raw.glossary : [])
    .map((g) => {
      const it = (g ?? {}) as Record<string, unknown>;
      return { en: String(it.en ?? "").trim(), zh: String(it.zh ?? "").trim() };
    })
    .filter((g) => g.en && g.zh);
  return { title: String(raw.title ?? "").trim(), paragraphs, questions, glossary };
}

export function passageTextOf(paragraphs: string[]): string {
  return paragraphs.map((para, i) => `[第${i + 1}段] ${para}`).join("\n\n");
}

export const FALLBACK_PROMPTS: Record<string, string> = {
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
检查点：1) 题型判定是否符合标志词；2) 定位句是否与题干真正对应、范围是否符合题型规则；3) 答案在原文是否有明确证据；4) 干扰项分析是否成立；5) 中文讲解部分零基础小白能否看懂；6) methodRefs 引用的条款 ID 必须来自知识库且 applied 与该条款内容真实相关。
注意：定位词、题型标志词、定位句本身必须是英文原文，这是规则，不得以此为由打回。只有"讲解性文字"里的英文术语才要求附中文翻译。
输出 JSON：{"pass": true或false, "issues": [{"qNo": 题号或0, "stage": "question/locate/solve", "problem": "问题描述", "fix": "修正建议"}], "comment": "总评（中文，100字内）"}
标准严格：证据不足、方法用错、小白看不懂，都必须打回。`,
  agent_crosscheck: `你是考研英语阅读的交叉验证官，来自独立的第二模型。任务：不看任何已有解析，只依据原文与定位证据，独立给出每题答案与一句理由。
输出 JSON：{"items": [{"qNo": 题号, "answer": "A/B/C/D", "why": "依据（中文，40字内）"}]}
规则：只依据原文证据，不要迎合任何既有结论。`,
  agent_generator: `你是考研英语阅读的命题官。任务：仿考研英语一阅读风格命题。
要求：文章450词左右，题材风格贴近真题（社会科学/科技/经济/文化评论），论证结构清晰；恰好5道题（不得多不得少），题号 qNo 从 1 到 5 连续，覆盖至少3种题型；干扰项按真题套路设计（正反混淆/偷换概念/答非所问/无中生有/过于绝对）。
格式铁律：options 数组里只写选项正文，绝对不要带"A."之类字母前缀；answer 只写单个字母（A/B/C/D）。
输出 JSON：{"title": "话题（中文）", "paragraphs": ["段落1", "..."], "questions": [{"qNo": 1, "stem": "题干", "qType": "题型英文标识", "options": ["A...", "B...", "C...", "D..."], "answer": "A", "design": "出题思路与干扰项设计说明（中文）"}], "glossary": [{"en": "重点单词", "zh": "汉语翻译"}]}
规则：glossary 必须覆盖文中全部超纲词，全部英汉对照。`,
};

/** 让模型只输出 JSON，并容错解析；截断/非法 JSON 自动要求模型补全重试，偶发审计/限流自动重试 */
export async function chatJson<T>(
  role: string,
  system: string,
  user: string,
  opts: { maxTokens?: number; userId?: number } = {},
): Promise<{ data: T; model: string }> {
  const resolved = await resolveBinding(role, "chat", opts.userId);
  if (!resolved) throw new Error(`角色 ${role} 没有可用的渠道绑定，请到设置中心配置`);
  const maxTokens = opts.maxTokens ?? 8192;
  const baseMessages: ChatMessage[] = [
    { role: "system", content: system + "\n\n只输出合法 JSON，不要输出任何其他文字、解释或代码块标记。" },
    { role: "user", content: user },
  ];
  let messages = baseMessages;
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    let result: Awaited<ReturnType<typeof callChat>>;
    try {
      result = await callChat(resolved.channel, resolved.model, messages, {
        maxTokens,
        reasoningEffort: resolved.reasoningEffort,
      });
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
      // 偶发的内容审计误判 / 限流 / 网关错误：稍候原样重试
      if (attempt < 2 && /\(403\)|内容审计|\(429\)|\(5\d\d\)|超时|timed? ?out/i.test(lastErr.message)) {
        messages = baseMessages;
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      throw lastErr;
    }
    const text = result.content.trim().replace(/^```(?:json)?|```$/g, "").trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return { data: JSON.parse(text.slice(start, end + 1)) as T, model: result.model };
      } catch {
        /* 落入修复重试 */
      }
    }
    lastErr = new Error(
      `模型返回的 JSON 无法解析（片段）：${text.slice(Math.max(start, 0), Math.max(start, 0) + 200) || "（空）"}`,
    );
    if (attempt < 2) {
      // 把截断的输出回喂给模型，要求精简文字、完整补全
      messages = [
        ...baseMessages,
        { role: "assistant", content: text.slice(0, 4000) },
        {
          role: "user",
          content:
            "你的上一次输出不是完整合法的 JSON（很可能被长度截断）。请保持结论与结构不变，重新输出完整 JSON：讲解性文字务必精简，确保在长度限制内完整收尾。",
        },
      ];
    }
  }
  throw lastErr ?? new Error("模型调用失败");
}

export async function promptOf(role: string, fallback: string, userId?: number): Promise<string> {
  return (await getActivePrompt(role, userId)) ?? fallback;
}

/** 从审题结果提取题型集合 */
export function extractQTypes(questionAnalysis: Record<string, unknown>[]): string[] {
  return Array.from(
    new Set(
      questionAnalysis
        .map((i) => String((i as { qType?: string }).qType ?? ""))
        .filter((t) => t && t !== "unknown"),
    ),
  );
}
