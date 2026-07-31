import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/providers/trpc";
import { PaperCard } from "@/components/ink/decor";
import { useUser } from "@/hooks/useUser";
import { usePipelineJob } from "@/hooks/usePipelineJob";
import { PipelinePanel } from "@/components/pipeline/PipelinePanel";
import { ArticleReader } from "./ArticleReader";
import { StructureBlock } from "./StructureBlock";
import { QuestionAnalysisBlock } from "./QuestionAnalysisBlock";
import { CollapsibleAnalysis } from "./CollapsibleAnalysis";
import {
  QTYPE_ZH,
  resultFromPayload,
  type ClauseRow,
  type PipelineResult,
} from "@/lib/analysisTypes";

export type GeneratedPayload = {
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

interface Props {
  setId: number;
  payload: GeneratedPayload;
}

/**
 * AI 生成题练习视图：与真题完全同等待遇——
 * 点词查词 / 长难句拆解 / 结构图 / 五段式 AI 流水线解析 / 错题入册。
 */
export function GeneratedPractice({ setId, payload }: Props) {
  const utils = trpc.useUtils();
  const { user } = useUser();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<PipelineResult | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const savedJobRef = useRef<number | null>(null);

  const { job, start, retry, reset, starting, retrying, now } = usePipelineJob("generated", setId);
  const saveResult = trpc.agent.saveResult.useMutation();
  const { data: clauseRows } = trpc.method.clauses.useQuery(undefined, { staleTime: Infinity });
  const clauseMap = useMemo(
    () => new Map(((clauseRows ?? []) as ClauseRow[]).map((c) => [c.clauseId, c])),
    [clauseRows],
  );

  const questions = useMemo(() => payload.questions ?? [], [payload]);
  const keyOf = (qNo: number) => `g${qNo}`;
  const allAnswered = questions.every((q) => answers[keyOf(q.qNo)]);
  const running = job?.status === "running";
  const done = result !== null;
  const verdicts = result?.verdicts ?? {};

  useEffect(() => {
    if (job?.status !== "done" || savedJobRef.current === job.id) return;
    savedJobRef.current = job.id;
    const r = resultFromPayload(job.payload);
    setResult(r);
    const jobAnswers = (job.answers ?? {}) as Record<string, string>;
    const hasFreshAnswers = Object.keys(answers).length > 0;
    if (!hasFreshAnswers && Object.keys(jobAnswers).length > 0) {
      setAnswers(jobAnswers);
      return; // 恢复视图：作答与判分已在当初落库
    }
    if (!hasFreshAnswers) return;
    saveResult
      .mutateAsync({
        kind: "generated",
        passageId: setId,
        payload: job.payload,
        modelUsed: r.modelsUsed.join(" | "),
        userId: user?.id,
        answers,
        verdicts: r.verdicts,
        solvedItems: r.solved.map((x) => ({ qNo: x.qNo, answer: x.answer })),
        durationSec: Math.round((Date.now() - startTimeRef.current) / 1000),
        skipAnalysis: true,
      })
      .then(() => {
        utils.agent.stats.invalidate();
        utils.wrong.list.invalidate();
      })
      .catch(() => void 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status, job?.id]);

  function again() {
    setResult(null);
    setAnswers({});
    savedJobRef.current = null;
    startTimeRef.current = Date.now();
    reset();
  }

  return (
    <div className="grid xl:grid-cols-[3fr_2fr] gap-8 min-w-0">
      {/* 文章：与真题同一阅读器 */}
      <ArticleReader
        paragraphs={payload.paragraphs ?? []}
        kind="generated"
        refId={setId}
        headerLabel={payload.title ?? "生成阅读"}
      >
        {done && result?.structure && (
          <StructureBlock kind="generated" refId={setId} structure={result.structure} />
        )}
        {(payload.glossary ?? []).length > 0 && (
          <div className="mt-8 border-t border-[var(--line)] pt-4">
            <div className="meta-label mb-2">GLOSSARY · 词汇英汉对照</div>
            <div className="flex flex-wrap gap-2">
              {(payload.glossary ?? []).map((g, i) => (
                <span key={i} className="px-2.5 py-1 border border-[var(--line)] rounded-[2px] text-[13px]">
                  <b style={{ fontFamily: "var(--font-en)" }}>{g.en}</b>
                  <span className="text-[var(--ink-3)] ml-1.5">{g.zh}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </ArticleReader>

      {/* 题目区 */}
      <div className="space-y-5 min-w-0">
        {questions.map((q) => {
          const qid = keyOf(q.qNo);
          const solvedItem = result?.solved.find((s) => s.qNo === q.qNo);
          const verdict = verdicts[qid];
          const locked = running || done || job?.status === "error";
          return (
            <PaperCard key={q.qNo} className="p-5" frame={done && verdict !== undefined}>
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <div className="text-[16px] font-bold leading-relaxed" style={{ fontFamily: "var(--font-en)" }}>
                  {q.qNo}. {q.stem}
                </div>
                <span className="meta-label shrink-0">{QTYPE_ZH[q.qType ?? ""] ?? ""}</span>
              </div>
              <div className="space-y-2">
                {q.options.map((opt, oi) => {
                  const label = "ABCD"[oi];
                  const chosen = answers[qid] === label;
                  const isCorrect = done && solvedItem?.answer === label;
                  const isWrongPick = done && chosen && solvedItem && solvedItem.answer !== label;
                  return (
                    <button
                      key={label}
                      disabled={locked}
                      onClick={() => setAnswers((a) => ({ ...a, [qid]: label }))}
                      className={`w-full text-left px-3 py-2 border rounded-[2px] text-[14.5px] leading-relaxed transition-colors ${
                        isCorrect
                          ? "border-[var(--bamboo)] bg-[var(--bamboo)]/10 font-bold"
                          : isWrongPick
                            ? "border-[var(--vermilion)] bg-[var(--vermilion)]/10"
                            : chosen
                              ? "border-[var(--ink)] bg-[var(--paper-deep)]"
                              : "border-[var(--line)] hover:border-[var(--ink-3)]"
                      }`}
                      style={{ fontFamily: "var(--font-en)" }}
                    >
                      <b className="mr-2">[{label}]</b>
                      {opt}
                    </button>
                  );
                })}
              </div>
              {done && verdict !== undefined && (
                <div className={`mt-3 text-[14px] font-bold ${verdict ? "text-[var(--bamboo)]" : "text-[var(--vermilion)]"}`}>
                  {verdict ? "✓ 答对了" : `✗ 答错了，正确答案 ${solvedItem?.answer ?? q.answer}`}
                </div>
              )}
              {done && solvedItem && result && (
                <CollapsibleAnalysis label={`第 ${q.qNo} 题 · AI 教练解析`}>
                  <QuestionAnalysisBlock
                    qNo={q.qNo}
                    qAnalysis={result.qAnalysis}
                    locateResult={result.locateResult}
                    solvedItem={solvedItem}
                    crosscheck={result.crosscheck}
                    clauseMap={clauseMap}
                  />
                </CollapsibleAnalysis>
              )}
              {done && !solvedItem && q.design && (
                <div className="mt-3 text-[13.5px] text-[var(--ink-2)] bg-[var(--paper-deep)]/50 p-3 rounded-[2px]">
                  命题说明 · 答案 <b className="text-[var(--vermilion)]">{q.answer}</b>：{q.design}
                </div>
              )}
            </PaperCard>
          );
        })}

        {/* 交卷 / 流水线面板 */}
        <PaperCard frame className="p-6 text-center sticky bottom-4">
          <PipelinePanel
            job={job}
            now={now}
            starting={starting}
            retrying={retrying}
            canSubmit={allAnswered && !!user}
            remaining={questions.length - Object.keys(answers).length}
            onStart={() => { startTimeRef.current = Date.now(); void start(answers); }}
            onRetry={() => void retry()}
            doneSlot={
              done ? (
                <div>
                  <p className="font-bold text-[17px] mb-1">
                    本次得分：
                    <span className="text-[var(--vermilion)] text-[24px] mx-1">
                      {Object.values(verdicts).filter(Boolean).length} / {questions.length}
                    </span>
                  </p>
                  {result?.review && (
                    <p className="text-[13.5px] text-[var(--ink-2)] mb-2">
                      校验官总评：{String((result.review as { comment?: string }).comment ?? "通过")}
                    </p>
                  )}
                  <p className="text-[13px] text-[var(--ink-3)] mb-3">错题已自动收入错题本，与真题错题同等待遇</p>
                  <button onClick={again} className="px-5 py-2 border border-[var(--ink)] rounded-[2px] text-[15px] hover:bg-[var(--paper-deep)]">
                    再练一遍
                  </button>
                </div>
              ) : undefined
            }
          />
          {!user && !running && !done && (
            <p className="text-[12.5px] text-[var(--vermilion)] mt-2">登录后才能交卷解析（解析任务归入你的账号）</p>
          )}
        </PaperCard>
      </div>
    </div>
  );
}
