import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { BrushTitle, InkReveal, PaperCard } from "@/components/ink/decor";
import { Seal } from "@/components/ink/Seal";
import { Q_TYPES } from "@contracts/types";

type GeneratedPayload = {
  title?: string;
  paragraphs?: string[];
  questions?: {
    qNo: number;
    stem: string;
    qType?: string;
    options: string[];
    answer: string;
    design?: string;
  }[];
  glossary?: { en: string; zh: string }[];
};

export default function GeneratePage() {
  const utils = trpc.useUtils();
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [focus, setFocus] = useState<string[]>([]);
  const [result, setResult] = useState<GeneratedPayload | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);

  const { data: list } = trpc.agent.generatedList.useQuery();
  const generate = trpc.agent.generate.useMutation({
    onSuccess: (r) => {
      setResult(r.set as GeneratedPayload);
      setShowAnswers(false);
      utils.agent.generatedList.invalidate();
    },
  });
  const loadDetail = async (id: number) => {
    const r = await utils.client.agent.generatedDetail.query({ id });
    if (r) {
      setResult(r.payload as GeneratedPayload);
      setShowAnswers(false);
    }
  };

  return (
    <div className="max-w-[1100px] mx-auto">
      <InkReveal className="mb-8">
        <div className="meta-label mb-2">AI QUESTION SMITH · 命题官</div>
        <h1 className="text-[34px] font-black">
          <BrushTitle vermilion>AI 出题</BrushTitle>
        </h1>
        <p className="text-[var(--ink-2)] mt-2 text-[15px]">
          仿考研英语一风格生成新阅读 + 5 道题，干扰项按真题套路设计，超纲词全部英汉对照。
        </p>
      </InkReveal>

      <div className="grid md:grid-cols-[320px_1fr] gap-6">
        {/* 出题面板 */}
        <div className="space-y-4">
          <PaperCard frame className="p-5">
            <div className="meta-label mb-2">TOPIC · 话题</div>
            <input
              className="w-full bg-transparent border border-[var(--line)] rounded-[2px] px-3 py-2 text-[14.5px] outline-none focus:border-[var(--ink-2)]"
              placeholder="如：人工智能与教育 / 城市公共交通…"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
            <div className="meta-label mt-4 mb-2">DIFFICULTY · 难度</div>
            <div className="flex gap-2">
              {([["easy", "偏简单"], ["medium", "标准"], ["hard", "偏难"]] as const).map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setDifficulty(v)}
                  className={`px-3 py-1.5 text-[14px] border rounded-[2px] ${difficulty === v ? "border-[var(--vermilion)] text-[var(--vermilion)] font-bold" : "border-[var(--line)]"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="meta-label mt-4 mb-2">FOCUS · 重点题型（可多选）</div>
            <div className="flex flex-wrap gap-1.5">
              {Q_TYPES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setFocus((f) => (f.includes(t.id) ? f.filter((x) => x !== t.id) : [...f, t.id]))}
                  className={`px-2 py-1 text-[13px] border rounded-[2px] ${focus.includes(t.id) ? "border-[var(--vermilion)] text-[var(--vermilion)]" : "border-[var(--line)] text-[var(--ink-2)]"}`}
                >
                  {t.name}
                </button>
              ))}
            </div>
            <button
              onClick={() => generate.mutate({ topic, difficulty, focusTypes: focus })}
              disabled={!topic || generate.isPending}
              className="w-full mt-5 px-4 py-3 bg-[var(--vermilion)] text-[var(--paper)] rounded-[2px] text-[15px] font-bold print-shadow disabled:opacity-40"
            >
              {generate.isPending ? "命题官工作中……" : "开始命题"}
            </button>
            {generate.isError && <p className="text-[13px] text-[var(--vermilion)] mt-2">{generate.error.message}</p>}
          </PaperCard>

          {/* 历史 */}
          {(list ?? []).length > 0 && (
            <PaperCard className="p-5">
              <div className="meta-label mb-2">HISTORY · 已生成</div>
              <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
                {(list ?? []).map((g) => (
                  <button
                    key={g.id}
                    onClick={() => loadDetail(g.id)}
                    className="w-full text-left text-[13.5px] py-1.5 border-b border-[var(--line)] last:border-b-0 hover:text-[var(--vermilion)]"
                  >
                    {g.topic} <span className="text-[var(--ink-3)]">· {new Date(g.createdAt).toLocaleDateString("zh-CN")}</span>
                  </button>
                ))}
              </div>
            </PaperCard>
          )}
        </div>

        {/* 成果展示 */}
        <div>
          {generate.isPending && (
            <PaperCard className="p-16 text-center">
              <Seal size={90} seed="gen-run" center="题" animate />
              <p className="mt-4 font-bold text-[16px]">命题官正在撰写文章与题目……</p>
              <p className="text-[13px] text-[var(--ink-3)] mt-1">约 450 词文章 + 5 道题 + 干扰项设计说明</p>
            </PaperCard>
          )}
          {result && !generate.isPending && (
            <InkReveal>
              <PaperCard frame className="p-6 md:p-8">
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-[22px] font-bold">{result.title ?? "生成阅读"}</h2>
                  <button
                    onClick={() => setShowAnswers(!showAnswers)}
                    className="px-3 py-1.5 text-[13.5px] border border-[var(--vermilion)] text-[var(--vermilion)] rounded-[2px]"
                  >
                    {showAnswers ? "隐藏答案与解析" : "查看答案与解析"}
                  </button>
                </div>
                <div className="reading-en mb-8">
                  {(result.paragraphs ?? []).map((p, i) => (
                    <p key={i}>
                      <span className="para-no">[{i + 1}]</span>
                      {p}
                    </p>
                  ))}
                </div>
                <div className="space-y-5">
                  {(result.questions ?? []).map((q) => (
                    <div key={q.qNo} className="border-t border-[var(--line)] pt-4">
                      <div className="font-bold text-[15px] mb-2" style={{ fontFamily: "var(--font-en)" }}>
                        {q.qNo}. {q.stem}
                      </div>
                      <div className="space-y-1 text-[14px]" style={{ fontFamily: "var(--font-en)" }}>
                        {q.options.map((o, i) => (
                          <div key={i} className={showAnswers && "ABCD"[i] === q.answer ? "font-bold text-[var(--bamboo)]" : ""}>
                            [{ "ABCD"[i] }] {o}
                          </div>
                        ))}
                      </div>
                      {showAnswers && (
                        <div className="mt-2 text-[13.5px] text-[var(--ink-2)] bg-[var(--paper-deep)]/50 p-3 rounded-[2px]">
                          答案 <b className="text-[var(--vermilion)]">{q.answer}</b> · {q.design}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {(result.glossary ?? []).length > 0 && (
                  <div className="mt-8 border-t border-[var(--line)] pt-4">
                    <div className="meta-label mb-2">GLOSSARY · 词汇英汉对照</div>
                    <div className="flex flex-wrap gap-2">
                      {(result.glossary ?? []).map((g, i) => (
                        <span key={i} className="px-2.5 py-1 border border-[var(--line)] rounded-[2px] text-[13px]">
                          <b style={{ fontFamily: "var(--font-en)" }}>{g.en}</b>
                          <span className="text-[var(--ink-3)] ml-1.5">{g.zh}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </PaperCard>
            </InkReveal>
          )}
          {!result && !generate.isPending && (
            <PaperCard className="p-16 text-center text-[var(--ink-3)]">
              <Seal size={80} seed="gen-idle" center="命" />
              <p className="mt-4 text-[15px]">输入话题，让命题官为你出一套仿真题</p>
            </PaperCard>
          )}
        </div>
      </div>
    </div>
  );
}
