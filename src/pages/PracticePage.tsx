import { useMemo, useRef, useState } from "react";
import { useParams, Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { StepSeal, Seal } from "@/components/ink/Seal";
import { PaperCard, StatusDot } from "@/components/ink/decor";
import { ClickableText } from "@/components/ClickableText";
import { buildAnalysisMarkdown, downloadMarkdown } from "@/lib/exportMarkdown";
import { useUser } from "@/hooks/useUser";
import { SOP_STEPS } from "@contracts/types";
import { splitSentences } from "@/lib/sentences";

/** 方法条款（来自笔记知识库） */
interface ClauseRow {
  clauseId: string;
  domain: string;
  refKey: string;
  title: string;
  content: string;
}

interface MethodRef {
  clauseId: string;
  title: string;
  applied: string;
}

/** 条款 → SOP 页锚点 */
function sopAnchor(c?: ClauseRow): string {
  if (!c) return "/sop";
  if (c.domain === "step" && /^S[1-6]$/.test(c.refKey)) return `/sop#${c.refKey}`;
  if (c.domain === "type") return `/sop#T-${c.refKey}`;
  if (c.domain === "logic") return "/sop#L-logic";
  if (c.domain === "option") return "/sop#O-options";
  return "/sop";
}

interface SentPop {
  paraNo: number;
  sentIdx: number;
  sentence: string;
  loading: boolean;
  data?: {
    segments?: { text: string; role: string; zh: string }[];
    skeleton?: string;
    skeletonZh?: string;
    fullZh?: string;
    grammar?: { point: string; explain: string }[];
    steps?: string[];
  };
  error?: string;
}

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
  methodRefs?: MethodRef[];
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
  const [sentMode, setSentMode] = useState(false);
  const [sentPop, setSentPop] = useState<SentPop | null>(null);
  const [structImg, setStructImg] = useState<{ loading: boolean; image?: string | null; reason?: string }>({ loading: false });
  const startTimeRef = useRef<number>(Date.now());
  const articleRef = useRef<HTMLDivElement>(null);

  const analyzeStructure = trpc.agent.analyzeStructure.useMutation();
  const analyzeQuestions = trpc.agent.analyzeQuestions.useMutation();
  const locate = trpc.agent.locate.useMutation();
  const solve = trpc.agent.solve.useMutation();
  const saveResult = trpc.agent.saveResult.useMutation();
  const lookup = trpc.vocab.lookup.useMutation();
  const parseSentence = trpc.method.parseSentence.useMutation();
  const structureImage = trpc.method.structureImage.useMutation();
  const { data: clauseRows } = trpc.method.clauses.useQuery(undefined, { staleTime: Infinity });
  const clauseMap = useMemo(
    () => new Map(((clauseRows ?? []) as ClauseRow[]).map((c) => [c.clauseId, c])),
    [clauseRows],
  );

  const onSentenceClick = async (paraNo: number, sentIdx: number, sentence: string) => {
    setSentPop({ paraNo, sentIdx, sentence, loading: true });
    try {
      const r = await parseSentence.mutateAsync({ passageId, paraNo, sentIdx, sentence });
      setSentPop({ paraNo, sentIdx, sentence, loading: false, data: r.analysis as SentPop["data"] });
    } catch (e) {
      setSentPop({ paraNo, sentIdx, sentence, loading: false, error: e instanceof Error ? e.message : "拆解失败" });
    }
  };

  const drawStructure = async () => {
    setStructImg({ loading: true });
    try {
      const r = await structureImage.mutateAsync({ passageId });
      setStructImg({ loading: false, image: r.image, reason: r.reason });
    } catch (e) {
      setStructImg({ loading: false, image: null, reason: e instanceof Error ? e.message : "绘图失败" });
    }
  };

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
            <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
              <div className="meta-label">PASSAGE · 全文（已标段{sentMode ? " · 点句子拆解" : " · 点单词查词"}）</div>
              <button
                onClick={() => { setSentMode(!sentMode); setPop(null); }}
                className={`text-[12.5px] px-2.5 py-1 border rounded-[2px] ${sentMode ? "border-[var(--vermilion)] text-[var(--vermilion)] font-bold" : "border-[var(--line)] text-[var(--ink-3)] hover:border-[var(--ink-2)]"}`}
              >
                {sentMode ? "✓ 长难句模式" : "长难句模式"}
              </button>
            </div>
            <div className="reading-en" onClick={() => pop && setPop(null)}>
              {passage.paragraphs.map((p, i) => (
                <p key={i}>
                  <span className="para-no">[{i + 1}]</span>
                  {sentMode ? (
                    <>
                      {splitSentences(p).map((s, si) => (
                        <span
                          key={si}
                          className="cursor-pointer rounded-[2px] hover:bg-[var(--vermilion)]/10 hover:text-[var(--vermilion)] transition-colors"
                          onClick={(e) => { e.stopPropagation(); onSentenceClick(i + 1, si, s); }}
                        >
                          {s}{" "}
                        </span>
                      ))}
                    </>
                  ) : (
                    <ClickableText text={p} inBook={inBook} onWord={onWordClick} />
                  )}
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
            {/* 长难句拆解面板 */}
            {sentPop && (
              <div className="ink-modal-mask" onClick={(e) => e.target === e.currentTarget && setSentPop(null)}>
                <div className="ink-modal p-6 max-w-[720px]">
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                      <div className="meta-label mb-1">长难句三步拆解 · 第{sentPop.paraNo}段第{sentPop.sentIdx + 1}句</div>
                      <p className="text-[14.5px] italic leading-relaxed" style={{ fontFamily: "var(--font-en)" }}>{sentPop.sentence}</p>
                    </div>
                    <button onClick={() => setSentPop(null)} className="text-[22px] leading-none px-1 shrink-0">×</button>
                  </div>
                  {sentPop.loading && <p className="text-[14px] text-[var(--ink-3)]">教练拆句中……（标点断开 → 复合句断开 → 主干/修饰断开）</p>}
                  {sentPop.error && <p className="text-[14px] text-[var(--vermilion)]">{sentPop.error}</p>}
                  {sentPop.data && (
                    <div className="space-y-4 text-[14.5px]">
                      {sentPop.data.steps && (
                        <div>
                          <div className="meta-label mb-1.5">三步拆解过程</div>
                          <ol className="space-y-1 list-decimal list-inside text-[var(--ink-2)]">
                            {sentPop.data.steps.map((s, i) => <li key={i}>{s}</li>)}
                          </ol>
                        </div>
                      )}
                      {sentPop.data.segments && (
                        <div>
                          <div className="meta-label mb-1.5">片段切分</div>
                          <div className="space-y-1.5">
                            {sentPop.data.segments.map((seg, i) => (
                              <div key={i} className="flex gap-2 items-baseline border-l-2 border-[var(--line)] pl-2">
                                <span className={`shrink-0 text-[11px] px-1.5 py-0.5 rounded-[2px] ${seg.role === "主干" ? "bg-[var(--vermilion)] text-[var(--paper)]" : "bg-[var(--paper-deep)] text-[var(--ink-3)]"}`}>{seg.role}</span>
                                <span>
                                  <span style={{ fontFamily: "var(--font-en)" }}>{seg.text}</span>
                                  <span className="text-[var(--ink-3)] text-[13px] block">{seg.zh}</span>
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {sentPop.data.skeleton && (
                        <div className="bg-[var(--paper-deep)]/60 rounded-[2px] p-3">
                          <div className="meta-label mb-1">句子主干</div>
                          <p style={{ fontFamily: "var(--font-en)" }}><b>{sentPop.data.skeleton}</b></p>
                          <p className="text-[var(--vermilion)] font-bold mt-1">{sentPop.data.skeletonZh}</p>
                        </div>
                      )}
                      {sentPop.data.fullZh && (
                        <p><b>全句通译：</b>{sentPop.data.fullZh}</p>
                      )}
                      {sentPop.data.grammar && sentPop.data.grammar.length > 0 && (
                        <div>
                          <div className="meta-label mb-1.5">语法点</div>
                          {sentPop.data.grammar.map((g, i) => (
                            <p key={i} className="text-[13.5px] text-[var(--ink-2)]"><b>{g.point}</b>：{g.explain}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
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
                    {/* 篇章结构图（AI 绘图，缓存） */}
                    <div className="mt-5 pt-4 border-t border-[var(--line)]">
                      {!structImg.image && !structImg.loading && (
                        <button onClick={drawStructure} className="text-[14px] px-4 py-2 border border-[var(--ink)] rounded-[2px] hover:bg-[var(--paper-deep)]">
                          画一张篇章结构图（AI 绘图）
                        </button>
                      )}
                      {structImg.loading && <p className="text-[13.5px] text-[var(--ink-3)]">画师研墨中……（约 30 秒）</p>}
                      {structImg.image && (
                        <div>
                          <div className="meta-label mb-2">篇章结构图 · 水墨示意</div>
                          <img src={structImg.image} alt="篇章结构图" className="w-full max-w-[520px] border border-[var(--line)] rounded-[2px]" />
                        </div>
                      )}
                      {structImg.reason && !structImg.image && !structImg.loading && (
                        <p className="text-[12.5px] text-[var(--ink-3)] mt-2">结构图暂不可用：{structImg.reason}</p>
                      )}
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
                        {solvedItem.methodRefs && solvedItem.methodRefs.length > 0 && (
                          <div className="mt-3 pt-3 border-t border-dashed border-[var(--line)]">
                            <div className="meta-label mb-2">方法应用 · 来自你的笔记</div>
                            <div className="space-y-2">
                              {solvedItem.methodRefs.map((m, mi) => {
                                const clause = clauseMap.get(m.clauseId);
                                return (
                                  <details key={mi} className="group border-l-2 border-[var(--bamboo)] pl-3">
                                    <summary className="cursor-pointer text-[13.5px] list-none">
                                      <b className="text-[var(--bamboo)]">{m.title || clause?.title || m.clauseId}</b>
                                      <span className="text-[var(--ink-2)]"> — {m.applied}</span>
                                      <span className="text-[11px] text-[var(--ink-3)] ml-2 group-open:hidden">展开笔记原文 ▾</span>
                                    </summary>
                                    {clause && (
                                      <div className="mt-1.5 text-[12.5px] text-[var(--ink-3)] leading-relaxed bg-[var(--paper-deep)]/50 rounded-[2px] p-2">
                                        《考研传统阅读》笔记 · {clause.title}：{clause.content}
                                        <Link to={sopAnchor(clause)} className="block mt-1 text-[var(--vermilion)] font-bold">→ 到 SOP 图谱复习此法</Link>
                                      </div>
                                    )}
                                  </details>
                                );
                              })}
                            </div>
                          </div>
                        )}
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
