import { useMemo, useRef, useState } from "react";
import { useParams, Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { StepSeal, Seal } from "@/components/ink/Seal";
import { PaperCard, StatusDot } from "@/components/ink/decor";
import { ClickableText } from "@/components/ClickableText";
import { buildAnalysisMarkdown, downloadMarkdown } from "@/lib/exportMarkdown";
import { useUser } from "@/hooks/useUser";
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

interface VocabPop {
  word: string;
  x: number;
  y: number;
  loading: boolean;
  zh?: string;
  contextZh?: string;
  error?: string;
}

interface AnalysisRow {
  id: number;
  passageId: number;
  payload: Record<string, unknown>;
  modelUsed: string;
  createdAt: Date;
}

export default function PracticePage() {
  const { id } = useParams<{ id: string }>();
  const passageId = Number(id);
  const { data, isLoading } = trpc.passage.detail.useQuery({ id: passageId });
  const utils = trpc.useUtils();
  const { user } = useUser();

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
  const [elapsed, setElapsed] = useState<Record<string, number>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyModel, setHistoryModel] = useState("");
  const [pop, setPop] = useState<VocabPop | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const articleRef = useRef<HTMLDivElement>(null);

  const analyzeStructure = trpc.agent.analyzeStructure.useMutation();
  const analyzeQuestions = trpc.agent.analyzeQuestions.useMutation();
  const locate = trpc.agent.locate.useMutation();
  const solve = trpc.agent.solve.useMutation();
  const saveResult = trpc.agent.saveResult.useMutation();
  const lookup = trpc.vocab.lookup.useMutation();

  // 生词本（用于文内高亮已收词）
  const { data: vocabRows, refetch: refetchVocab } = trpc.vocab.list.useQuery(
    { userId: user?.id ?? 0 },
    { enabled: !!user },
  );
  const inBook = useMemo(
    () => new Set(((vocabRows ?? []) as { word: string }[]).map((v) => v.word)),
    [vocabRows],
  );

  // 解析历史
  const { data: historyRows } = trpc.agent.analysisList.useQuery(
    { passageId },
    { enabled: historyOpen },
  );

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
    setElapsed({});
    const models: string[] = [];
    try {
      let t0 = Date.now();
      setStage("structure");
      const s = await analyzeStructure.mutateAsync({ passageId });
      setStructure(s.structure as Record<string, unknown>);
      models.push(`结构:${s.model}`);
      setElapsed((m) => ({ ...m, structure: Math.round((Date.now() - t0) / 1000) }));

      t0 = Date.now();
      setStage("question");
      const qa = await analyzeQuestions.mutateAsync({ passageId });
      setQAnalysis(qa.items as QAItem[]);
      models.push(`审题:${qa.model}`);
      setElapsed((m) => ({ ...m, question: Math.round((Date.now() - t0) / 1000) }));

      t0 = Date.now();
      setStage("locate");
      const lc = await locate.mutateAsync({ passageId, questionAnalysis: qa.items as Record<string, unknown>[] });
      setLocateResult(lc.items as LocateItem[]);
      models.push(`定位:${lc.model}`);
      setElapsed((m) => ({ ...m, locate: Math.round((Date.now() - t0) / 1000) }));

      t0 = Date.now();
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
      setElapsed((m) => ({ ...m, solve: Math.round((Date.now() - t0) / 1000) }));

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
        userId: user?.id,
        answers,
        verdicts: sv.verdicts,
        solvedItems: (sv.solved as SolveItem[]).map((x) => ({ qNo: x.qNo, answer: x.answer })),
        durationSec: Math.round((Date.now() - startTimeRef.current) / 1000),
      });
      utils.agent.stats.invalidate();
      utils.wrong.list.invalidate();
      setStage("done");
    } catch (e) {
      setStage("error");
      setStageNote(e instanceof Error ? e.message : String(e));
    }
  }

  /** 点词查词 */
  async function onWordClick(word: string, e: React.MouseEvent) {
    if (!user || !articleRef.current) return;
    const rect = articleRef.current.getBoundingClientRect();
    const x = Math.min(e.clientX - rect.left, rect.width - 310);
    const y = e.clientY - rect.top + 14;
    setPop({ word, x, y, loading: true });
    try {
      const r = await lookup.mutateAsync({ userId: user.id, word, passageId });
      const ctx = (r.item?.context ?? "") as string;
      const ctxZh = ctx.includes("\n译：") ? ctx.split("\n译：")[1] : "";
      setPop({ word, x, y, loading: false, zh: r.item?.zh ?? "", contextZh: ctxZh });
      refetchVocab();
    } catch (err) {
      setPop({ word, x, y, loading: false, error: err instanceof Error ? err.message : "查词失败" });
    }
  }

  /** 载入历史解析 */
  function loadHistory(row: AnalysisRow) {
    const p = row.payload as {
      structure?: Record<string, unknown>;
      questionAnalysis?: QAItem[];
      locateResult?: LocateItem[];
      solved?: SolveItem[];
      review?: Record<string, unknown>;
    };
    setStructure(p.structure ?? null);
    setQAnalysis(p.questionAnalysis ?? []);
    setLocateResult(p.locateResult ?? []);
    setSolved(p.solved ?? []);
    setReview(p.review ?? null);
    setTrace([]);
    setVerdicts({});
    setHistoryModel(row.modelUsed);
    setStage("done");
    setHistoryOpen(false);
  }

  /** 导出 Markdown */
  function exportMd(copyOnly: boolean) {
    if (!data) return;
    const md = buildAnalysisMarkdown({
      title: `${data.passage.year} 年英语一 Text ${data.passage.textNo}`,
      paragraphs: data.passage.paragraphs,
      structure,
      questionAnalysis: qAnalysis,
      locateResult,
      solved,
      review,
      modelUsed: modelsUsed.join(" | ") || historyModel,
    });
    if (copyOnly) {
      navigator.clipboard.writeText(md);
      setStageNote("已复制到剪贴板");
      setTimeout(() => setStageNote(""), 2500);
    } else {
      downloadMarkdown(`${data.passage.year}英语一Text${data.passage.textNo}-解析.md`, md);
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
        <div className="flex items-center gap-3 text-[13px] text-[var(--ink-3)]">
          <StatusDot ok={passage.verifyStatus === "verified"} warn={passage.verifyStatus !== "verified"} />
          {passage.verifyStatus === "verified" ? "双源校验一致" : "单源语料"}
          <button
            onClick={() => setHistoryOpen(!historyOpen)}
            className="px-3 py-1.5 border border-[var(--line)] rounded-[2px] text-[13px] hover:border-[var(--ink-2)] text-[var(--ink-2)]"
          >
            解析历史
          </button>
        </div>
      </div>

      {/* 解析历史抽屉 */}
      {historyOpen && (
        <PaperCard className="mb-6 p-5">
          <div className="meta-label mb-3">本篇解析档案 · ANALYSIS ARCHIVE</div>
          {((historyRows ?? []) as AnalysisRow[]).length === 0 && (
            <p className="text-[14px] text-[var(--ink-3)]">还没有存档——交卷解析一次即自动入档。</p>
          )}
          <div className="space-y-2">
            {((historyRows ?? []) as AnalysisRow[]).map((row) => (
              <div key={row.id} className="flex items-center gap-3 flex-wrap border border-[var(--line)] px-3 py-2 rounded-[2px]">
                <span className="text-[13px] font-mono">{new Date(row.createdAt).toLocaleString("zh-CN")}</span>
                <span className="text-[12px] text-[var(--ink-3)] flex-1 truncate">{row.modelUsed}</span>
                <button
                  onClick={() => loadHistory(row)}
                  className="text-[13px] text-[var(--vermilion)] underline underline-offset-4"
                >
                  载入查看
                </button>
              </div>
            ))}
          </div>
        </PaperCard>
      )}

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
          <div className="relative h-fit" ref={articleRef}>
          <PaperCard className="p-6 md:p-8 h-fit">
            <div className="meta-label mb-5">PASSAGE · 全文（已标段 · 点单词可查词入册）</div>
            <div className="reading-en" onClick={() => pop && setPop(null)}>
              {passage.paragraphs.map((p, i) => (
                <p key={i}>
                  <span className="para-no">[{i + 1}]</span>
                  <ClickableText text={p} inBook={inBook} onWord={onWordClick} />
                </p>
              ))}
            </div>
            {/* 查词气泡 */}
            {pop && (
              <div className="vocab-pop" style={{ left: pop.x, top: pop.y }} onClick={(e) => e.stopPropagation()}>
                <div className="flex items-baseline justify-between">
                  <span className="pop-word">{pop.word}</span>
                  <button className="text-[16px] px-1" onClick={() => setPop(null)}>×</button>
                </div>
                {pop.loading && <p className="text-[13px] text-[var(--ink-3)] mt-2">查阅中…</p>}
                {pop.error && <p className="text-[13px] text-[var(--vermilion)] mt-2">{pop.error}</p>}
                {!pop.loading && !pop.error && (
                  <>
                    <p className="text-[15px] mt-2 text-[var(--vermilion)] font-bold">{pop.zh}</p>
                    {pop.contextZh && <p className="text-[12.5px] text-[var(--ink-3)] mt-2 leading-relaxed">{pop.contextZh}</p>}
                    <p className="text-[12px] text-[var(--bamboo)] mt-2">✓ 已自动收入生词本</p>
                  </>
                )}
              </div>
            )}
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
          </div>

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
                  <div className="text-[12px] text-[var(--ink-3)] mt-2 space-y-0.5">
                    {Object.entries(STAGE_LABEL).map(([k, v]) => (
                      <div key={k} className={elapsed[k] !== undefined ? "" : k === stage ? "text-[var(--vermilion)]" : "opacity-40"}>
                        {elapsed[k] !== undefined ? `✓ ${v.label.split(" · ")[0]}（${elapsed[k]}s）` : k === stage ? `▸ ${v.label.split(" · ")[0]} 进行中` : `○ ${v.label.split(" · ")[0]}`}
                      </div>
                    ))}
                  </div>
                </div>
              ) : stage === "done" ? (
                <div>
                  <p className="font-bold text-[17px] mb-1">
                    {Object.keys(verdicts).length > 0 ? (
                      <>
                        本次得分：
                        <span className="text-[var(--vermilion)] text-[24px] mx-1">
                          {Object.values(verdicts).filter(Boolean).length} / {questions.length}
                        </span>
                      </>
                    ) : (
                      <span className="text-[15px] text-[var(--ink-2)]">历史解析回看{historyModel ? ` · ${historyModel.split(" | ")[0]}` : ""}</span>
                    )}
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
                  <div className="flex items-center justify-center gap-3 flex-wrap">
                    <button
                      onClick={() => { setStage("idle"); setAnswers({}); setSolved([]); setQAnalysis([]); setLocateResult([]); setStructure(null); setVerdicts({}); setTrace([]); setHistoryModel(""); startTimeRef.current = Date.now(); }}
                      className="px-5 py-2 border border-[var(--ink)] rounded-[2px] text-[15px] hover:bg-[var(--paper-deep)]"
                    >
                      再做一遍
                    </button>
                    <button
                      onClick={() => exportMd(false)}
                      className="px-4 py-2 border border-[var(--line)] rounded-[2px] text-[14px] hover:border-[var(--ink-2)]"
                    >
                      导出 .md
                    </button>
                    <button
                      onClick={() => exportMd(true)}
                      className="px-4 py-2 border border-[var(--line)] rounded-[2px] text-[14px] hover:border-[var(--ink-2)]"
                    >
                      复制全文
                    </button>
                    <Link to="/library" className="text-[var(--vermilion)] font-bold text-[15px]">回真题库 →</Link>
                  </div>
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
