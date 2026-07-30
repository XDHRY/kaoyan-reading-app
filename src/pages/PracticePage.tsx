import { useMemo, useState } from "react";
import { useParams, Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { StepSeal, Seal } from "@/components/ink/Seal";
import { PaperCard, StatusDot } from "@/components/ink/decor";
import { SOP_STEPS } from "@contracts/types";

type Stage = "idle" | "answering" | "structure" | "question" | "locate" | "solve" | "done" | "error";

const STAGE_LABEL: Record<string, { step: number; label: string }> = {
  structure: { step: 0, label: "结构分析师 · 拆解行文结构" },
  question: { step: 2, label: "审题官 · 读题 3Q" },
  locate: { step: 3, label: "定位官 · 定位解题范围" },
  solve: { step: 4, label: "解题官 + 校验官 · 对比解题" },
};

type QAItem = {
  qNo: number;
  qType?: string;
  qTypeZh?: string;
  stemZh?: string;
  locators?: string[];
  reasoning?: string;
};
type LocateItem = { qNo: number; paraNo?: number; sentence?: string; sentenceZh?: string; scope?: string };
type SolveItem = {
  qNo: number;
  answer: string;
  answerFeature?: string;
  answerZh?: string;
  evidence?: string;
  evidenceZh?: string;
  reasoning?: string;
  options?: { label: string; verdict: string; flawType?: string; analysis: string }[];
};

const QTYPE_ZH: Record<string, string> = {
  example: "例证题", attitude: "态度题", vocab: "语义题", cause: "因果题",
  viewpoint: "观点题", detail: "细节题", infer: "推断题", main: "主旨题", unknown: "待判定",
};

export default function PracticePage() {
  const { id } = useParams<{ id: string }>();
  const passageId = Number(id);
  const { data, isLoading } = trpc.passage.detail.useQuery({ id: passageId });
  const utils = trpc.useUtils();

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<Stage>("idle");
  const [stageNote, setStageNote] = useState("");
  const [structure, setStructure] = useState<Record<string, unknown> | null>(null);
  const [qAnalysis, setQAnalysis] = useState<QAItem[]>([]);
  const [locateResult, setLocateResult] = useState<LocateItem[]>([]);
  const [solved, setSolved] = useState<SolveItem[]>([]);
  const [review, setReview] = useState<Record<string, unknown> | null>(null);
  const [trace, setTrace] = useState<{ stage: string; ok: boolean; note: string }[]>([]);
  const [verdicts, setVerdicts] = useState<Record<string, boolean>>({});
  const [modelsUsed, setModelsUsed] = useState<string[]>([]);
  const [showStructure, setShowStructure] = useState(false);

  const analyzeStructure = trpc.agent.analyzeStructure.useMutation();
  const analyzeQuestions = trpc.agent.analyzeQuestions.useMutation();
  const locate = trpc.agent.locate.useMutation();
  const solve = trpc.agent.solve.useMutation();
  const saveResult = trpc.agent.saveResult.useMutation();

  const allAnswered = (data?.questions ?? []).every((q) => answers[String(q.id)]);
  const running = ["structure", "question", "locate", "solve"].includes(stage);

  const currentSopStep = useMemo(() => {
    if (stage === "idle" || stage === "answering") return allAnswered ? 5 : 1;
    if (stage === "done") return 5;
    return STAGE_LABEL[stage]?.step ?? 1;
  }, [stage, allAnswered]);

  async function runPipeline() {
    if (!data) return;
    setStageNote("");
    setTrace([]);
    setVerdicts({});
    const models: string[] = [];
    try {
      setStage("structure");
      const s = await analyzeStructure.mutateAsync({ passageId });
      setStructure(s.structure as Record<string, unknown>);
      models.push(`结构:${s.model}`);

      setStage("question");
      const qa = await analyzeQuestions.mutateAsync({ passageId });
      setQAnalysis(qa.items as QAItem[]);
      models.push(`审题:${qa.model}`);

      setStage("locate");
      const lc = await locate.mutateAsync({ passageId, questionAnalysis: qa.items as Record<string, unknown>[] });
      setLocateResult(lc.items as LocateItem[]);
      models.push(`定位:${lc.model}`);

      setStage("solve");
      const sv = await solve.mutateAsync({
        passageId,
        questionAnalysis: qa.items as Record<string, unknown>[],
        locateResult: lc.items as Record<string, unknown>[],
        structure: s.structure as Record<string, unknown>,
        userAnswers: answers,
      });
      setSolved(sv.solved as SolveItem[]);
      setReview(sv.review as Record<string, unknown>);
      setTrace(sv.trace);
      setVerdicts(sv.verdicts);
      models.push(`解题:${sv.model}`);
      setModelsUsed(models);

      await saveResult.mutateAsync({
        passageId,
        payload: {
          structure: s.structure,
          questionAnalysis: qa.items,
          locateResult: lc.items,
          solved: sv.solved,
          review: sv.review,
        },
        modelUsed: models.join(" | "),
        answers,
        verdicts: sv.verdicts,
      });
      utils.agent.stats.invalidate();
      setStage("done");
    } catch (e) {
      setStage("error");
      setStageNote(e instanceof Error ? e.message : String(e));
    }
  }

  if (isLoading) return <p className="text-[var(--ink-3)]">载入真题中……</p>;
  if (!data) return <p>真题不存在。<Link to="/library" className="text-[var(--vermilion)]">返回真题库</Link></p>;

  const { passage, questions } = data;

  return (
    <div>
      {/* 页头 */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <Link to="/library" className="text-[13px] text-[var(--ink-3)] hover:text-[var(--ink)]">← 真题库</Link>
          <h1 className="text-[28px] font-black mt-1">
            {passage.year} 年 · 英语一 · Text {passage.textNo}
          </h1>
        </div>
        <div className="flex items-center gap-2 text-[13px] text-[var(--ink-3)]">
          <StatusDot ok={passage.verifyStatus === "verified"} warn={passage.verifyStatus !== "verified"} />
          {passage.verifyStatus === "verified" ? "双源校验一致" : "单源语料"}
          {passage.verifyNote && <span title={passage.verifyNote}>（{passage.verifyNote.slice(0, 24)}…）</span>}
        </div>
      </div>

      <div className="grid lg:grid-cols-[220px_1fr] gap-6">
        {/* SOP 步骤侧栏 */}
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <div className="meta-label mb-4">SOP · 六步引导</div>
            <div className="space-y-1">
              {SOP_STEPS.map((s, i) => {
                const isCurrent = i === currentSopStep || (running && STAGE_LABEL[stage]?.step === i);
                return (
                  <div key={s.id} className="flex items-center gap-3">
                    <div className="flex flex-col items-center">
                      <StepSeal num={s.num} size={40} seed={`pr-${s.id}`} active={isCurrent} done={i < currentSopStep || stage === "done"} />
                      {i < SOP_STEPS.length - 1 && (
                        <svg width="2" height="18" aria-hidden="true">
                          <line x1="1" y1="0" x2="1" y2="18" stroke="var(--line)" strokeWidth="1.5" />
                        </svg>
                      )}
                    </div>
                    <div className={`text-[14px] ${isCurrent ? "font-bold text-[var(--vermilion)]" : "text-[var(--ink-2)]"}`}>
                      {s.name}
                    </div>
                  </div>
                );
              })}
            </div>
            {/* 当前步骤知识卡提示 */}
            <PaperCard className="mt-5 p-4">
              <div className="meta-label mb-2">TIP</div>
              <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                {stage === "done"
                  ? "对照右侧解析，复盘自己每一步是否用对了方法。"
                  : allAnswered
                    ? "已答完 5 题。点击「交卷解析」，AI 教练将按六步带你复盘。"
                    : "先标段，再一次性读完 5 道题（判题型/翻题干/定定位词），然后按题文同序逐题作答。"}
              </p>
            </PaperCard>
            {modelsUsed.length > 0 && (
              <div className="mt-4 text-[11px] text-[var(--ink-3)] leading-relaxed">
                {modelsUsed.map((m) => (
                  <div key={m}>{m}</div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* 主区：文章 + 题目 */}
        <div className="grid xl:grid-cols-[3fr_2fr] gap-8 min-w-0">
          {/* 文章 */}
          <PaperCard className="p-6 md:p-8 h-fit">
            <div className="meta-label mb-5">PASSAGE · 全文（已标段）</div>
            <div className="reading-en">
              {passage.paragraphs.map((p, i) => (
                <p key={i}>
                  <span className="para-no">[{i + 1}]</span>
                  {p}
                </p>
              ))}
            </div>
            {stage === "done" && structure && (
              <div className="mt-8 pt-6 border-t border-[var(--line)]">
                <button
                  onClick={() => setShowStructure(!showStructure)}
                  className="text-[15px] font-bold text-[var(--vermilion)]"
                >
                  {showStructure ? "收起" : "查看"}全文行文结构分析 {showStructure ? "▲" : "▼"}
                </button>
                {showStructure && (
                  <div className="mt-4 space-y-3 text-[15px]">
                    <p><b>篇章模式：</b>{String(structure.pattern ?? "")}</p>
                    <p><b>全文主旨：</b>{String(structure.gist ?? "")}</p>
                    <p><b>逻辑推进：</b>{String(structure.logicFlow ?? "")}</p>
                    <div className="space-y-2 mt-3">
                      {(structure.paragraphs as { no: number; role: string; topic: string; keySentence?: string }[] ?? []).map((p) => (
                        <div key={p.no} className="border-l-2 border-[var(--vermilion)] pl-3">
                          <b>第{p.no}段</b> · {p.role} — {p.topic}
                          {p.keySentence && (
                            <div className="text-[13px] text-[var(--ink-3)] italic" style={{ fontFamily: "var(--font-en)" }}>
                              {p.keySentence}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </PaperCard>

          {/* 题目区 */}
          <div className="space-y-5 min-w-0">
            {questions.map((q) => {
              const qid = String(q.id);
              const solvedItem = solved.find((s) => s.qNo === q.qNo);
              const verdict = verdicts[qid];
              return (
                <PaperCard key={q.id} className="p-5" frame={stage === "done" && verdict !== undefined}>
                  <div className="flex items-baseline justify-between gap-2 mb-3">
                    <div className="text-[16px] font-bold leading-relaxed" style={{ fontFamily: "var(--font-en)" }}>
                      {q.qNo}. {q.stem}
                    </div>
                    <span className="meta-label shrink-0">{QTYPE_ZH[q.qType] ?? ""}</span>
                  </div>
                  <div className="space-y-2">
                    {q.options.map((opt, oi) => {
                      const label = "ABCD"[oi];
                      const chosen = answers[qid] === label;
                      const isCorrect = stage === "done" && solvedItem?.answer === label;
                      const isWrongPick = stage === "done" && chosen && solvedItem && solvedItem.answer !== label;
                      return (
                        <button
                          key={label}
                          disabled={stage !== "idle" && stage !== "answering"}
                          onClick={() => {
                            setAnswers((a) => ({ ...a, [qid]: label }));
                            setStage("answering");
                          }}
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
                  {stage === "done" && verdict !== undefined && (
                    <div className={`mt-3 text-[14px] font-bold ${verdict ? "text-[var(--bamboo)]" : "text-[var(--vermilion)]"}`}>
                      {verdict ? "✓ 答对了" : `✗ 答错了，正确答案 ${solvedItem?.answer ?? "?"}`}
                    </div>
                  )}

                  {/* 解析 */}
                  {stage === "done" && solvedItem && (
                    <div className="mt-4 pt-4 border-t border-[var(--line)] space-y-3 text-[14.5px]">
                      {qAnalysis.find((x) => x.qNo === q.qNo) && (
                        <div>
                          <div className="meta-label mb-1">审题 3Q</div>
                          {(() => {
                            const qa = qAnalysis.find((x) => x.qNo === q.qNo)!;
                            return (
                              <div className="space-y-1">
                                <p>题型：<b>{qa.qTypeZh ?? QTYPE_ZH[qa.qType ?? ""] ?? qa.qType}</b>（{qa.reasoning}）</p>
                                <p>题干翻译：{qa.stemZh}</p>
                                <p>定位词：<b>{(qa.locators ?? []).join(" / ")}</b></p>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                      {locateResult.find((x) => x.qNo === q.qNo) && (
                        <div>
                          <div className="meta-label mb-1">定位</div>
                          {(() => {
                            const lc = locateResult.find((x) => x.qNo === q.qNo)!;
                            return (
                              <div className="space-y-1">
                                <p>第 <b>{lc.paraNo}</b> 段 · {lc.scope}</p>
                                {lc.sentence && (
                                  <p className="text-[13.5px] text-[var(--ink-2)] italic border-l-2 border-[var(--vermilion)] pl-2" style={{ fontFamily: "var(--font-en)" }}>
                                    {lc.sentence}
                                  </p>
                                )}
                                {lc.sentenceZh && <p className="text-[13.5px] text-[var(--ink-3)]">{lc.sentenceZh}</p>}
                              </div>
                            );
                          })()}
                        </div>
                      )}
                      <div>
                        <div className="meta-label mb-1">解题</div>
                        <p>答案 <b className="text-[var(--vermilion)] text-[16px]">{solvedItem.answer}</b>
                          {solvedItem.answerFeature && <>（{solvedItem.answerFeature}）</>}
                          {solvedItem.answerZh && <span className="text-[var(--ink-2)]"> {solvedItem.answerZh}</span>}
                        </p>
                        {solvedItem.options && (
                          <div className="mt-2 space-y-1.5">
                            {solvedItem.options.map((o) => (
                              <p key={o.label} className="text-[13.5px]">
                                <b className={o.verdict === "对" ? "text-[var(--bamboo)]" : "text-[var(--ink-3)]"}>[{o.label}]</b>{" "}
                                {o.analysis}
                                {o.flawType && <span className="text-[var(--vermilion)]">（{o.flawType}）</span>}
                              </p>
                            ))}
                          </div>
                        )}
                        {solvedItem.reasoning && <p className="mt-2 text-[var(--ink-2)] leading-relaxed">{solvedItem.reasoning}</p>}
                      </div>
                    </div>
                  )}
                </PaperCard>
              );
            })}

            {/* 交卷按钮 / 流水线状态 */}
            <PaperCard frame className="p-6 text-center sticky bottom-4">
              {stage === "error" && (
                <div className="text-[var(--vermilion)] text-[14px] mb-3">
                  解析失败：{stageNote}
                </div>
              )}
              {running ? (
                <div>
                  <Seal size={72} seed={`run-${stage}`} center="析" animate />
                  <p className="mt-3 font-bold text-[16px]">{STAGE_LABEL[stage]?.label}……</p>
                  <p className="text-[13px] text-[var(--ink-3)] mt-1">AI 教练正在按 SOP 逐步工作，请稍候</p>
                </div>
              ) : stage === "done" ? (
                <div>
                  <p className="font-bold text-[17px] mb-1">
                    本次得分：
                    <span className="text-[var(--vermilion)] text-[24px] mx-1">
                      {Object.values(verdicts).filter(Boolean).length} / {questions.length}
                    </span>
                  </p>
                  {review && (
                    <p className="text-[13.5px] text-[var(--ink-2)] mb-2">
                      校验官总评：{String((review as { comment?: string }).comment ?? "通过")}
                    </p>
                  )}
                  {trace.length > 0 && (
                    <div className="text-[12px] text-[var(--ink-3)] mb-3 space-y-0.5">
                      {trace.map((t, i) => (
                        <div key={i}>{t.ok ? "✓" : "↺"} {t.note}</div>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={() => { setStage("idle"); setAnswers({}); setSolved([]); setQAnalysis([]); setLocateResult([]); setStructure(null); setVerdicts({}); setTrace([]); }}
                    className="px-5 py-2 border border-[var(--ink)] rounded-[2px] text-[15px] hover:bg-[var(--paper-deep)] mr-3"
                  >
                    再做一遍
                  </button>
                  <Link to="/library" className="text-[var(--vermilion)] font-bold">回真题库 →</Link>
                </div>
              ) : (
                <div>
                  <button
                    onClick={runPipeline}
                    disabled={!allAnswered}
                    className={`px-8 py-3 rounded-[2px] text-[16px] font-bold transition-colors ${
                      allAnswered
                        ? "bg-[var(--vermilion)] text-[var(--paper)] print-shadow hover:bg-[var(--vermilion-deep)]"
                        : "bg-[var(--paper-deep)] text-[var(--ink-3)] cursor-not-allowed"
                    }`}
                  >
                    {allAnswered ? "交卷 · AI 教练解析" : `还剩 ${questions.length - Object.keys(answers).length} 题未答`}
                  </button>
                  <p className="text-[12px] text-[var(--ink-3)] mt-2">
                    解析由四个 AI 角色接力完成：结构 → 审题 → 定位 → 解题+校验
                  </p>
                </div>
              )}
            </PaperCard>
          </div>
        </div>
      </div>
    </div>
  );
}
