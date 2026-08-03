import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { trpc } from "@/providers/trpc";
import { PaperCard } from "@/components/ink/decor";
import { ClickableText } from "@/components/ClickableText";
import { useUser } from "@/hooks/useUser";
import { splitSentences } from "@/lib/sentences";

interface VocabPop {
  word: string;
  x: number;
  y: number;
  loading: boolean;
  zh?: string;
  contextZh?: string;
  error?: string;
}

export interface SentPopData {
  segments?: { text: string; role: string; zh: string }[];
  skeleton?: string;
  skeletonZh?: string;
  fullZh?: string;
  grammar?: { point: string; explain: string }[];
  steps?: string[];
}

interface SentPop {
  paraNo: number;
  sentIdx: number;
  sentence: string;
  loading: boolean;
  data?: SentPopData;
  error?: string;
}

interface Props {
  paragraphs: string[];
  kind: "exam" | "generated";
  refId: number;
  /** 真题传 passageId 以便词条回溯出处；生成题省略 */
  vocabPassageId?: number;
  headerLabel?: string;
  /** 追加在文章之后的块（如结构分析） */
  children?: ReactNode;
}

/** 文章阅读器：标段 + 点词查词 + 长难句三步拆解（真题/生成题通用） */
export function ArticleReader({ paragraphs, kind, refId, vocabPassageId, headerLabel, children }: Props) {
  const { user } = useUser();
  const [sentMode, setSentMode] = useState(false);
  const [pop, setPop] = useState<VocabPop | null>(null);
  const [sentPop, setSentPop] = useState<SentPop | null>(null);
  const articleRef = useRef<HTMLDivElement>(null);

  const lookup = trpc.vocab.lookup.useMutation();
  const parseSentence = trpc.method.parseSentence.useMutation();

  const { data: vocabRows, refetch: refetchVocab } = trpc.vocab.list.useQuery(undefined, { enabled: !!user });
  const inBook = useMemo(
    () => new Set(((vocabRows ?? []) as { word: string }[]).map((v) => v.word)),
    [vocabRows],
  );

  const popElRef = useRef<HTMLDivElement>(null);
  const wordSeqRef = useRef(0);
  const sentSeqRef = useRef(0);

  const onSentenceClick = async (paraNo: number, sentIdx: number, sentence: string) => {
    const seq = ++sentSeqRef.current;
    setSentPop({ paraNo, sentIdx, sentence, loading: true });
    try {
      const r = await parseSentence.mutateAsync({ kind, refId, paraNo, sentIdx, sentence });
      if (seq !== sentSeqRef.current) return; // 竞态守卫：只认最后一次点击
      setSentPop({ paraNo, sentIdx, sentence, loading: false, data: r.analysis as SentPopData });
    } catch (e) {
      if (seq !== sentSeqRef.current) return;
      setSentPop({ paraNo, sentIdx, sentence, loading: false, error: e instanceof Error ? e.message : "拆解失败" });
    }
  };

  async function onWordClick(word: string, e: React.MouseEvent) {
    if (!user || !articleRef.current) return;
    const seq = ++wordSeqRef.current;
    const rect = articleRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top + 14;
    setPop({ word, x, y, loading: true });
    try {
      const r = await lookup.mutateAsync({ word, passageId: vocabPassageId });
      if (seq !== wordSeqRef.current) return; // 竞态守卫
      const ctx = (r.item?.context ?? "") as string;
      const ctxZh = ctx.includes("\n译：") ? ctx.split("\n译：")[1] : "";
      setPop({ word, x, y, loading: false, zh: r.item?.zh ?? "", contextZh: ctxZh });
      refetchVocab();
    } catch (err) {
      if (seq !== wordSeqRef.current) return;
      setPop({ word, x, y, loading: false, error: err instanceof Error ? err.message : "查词失败" });
    }
  }

  // 气泡钳制：挂载后实测尺寸，左右不越界、触底则上翻
  useEffect(() => {
    const el = popElRef.current;
    const host = articleRef.current;
    if (!pop || !el || !host) return;
    const hostRect = host.getBoundingClientRect();
    const bw = el.offsetWidth;
    const bh = el.offsetHeight;
    let x = Math.max(4, Math.min(pop.x, hostRect.width - bw - 4));
    let y = pop.y;
    if (y + bh > hostRect.height - 4) {
      y = Math.max(4, pop.y - bh - 28); // 上翻到点击位置上方
    }
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }, [pop]);

  return (
    <div className="relative h-fit" ref={articleRef}>
      <PaperCard className="p-6 md:p-8 h-fit">
        <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
          <div className="meta-label">
            {headerLabel ?? "PASSAGE · 全文"}（已标段{sentMode ? " · 点句子拆解" : " · 点单词查词"}）
          </div>
          <button
            onClick={() => { setSentMode(!sentMode); setPop(null); }}
            className={`text-[12.5px] px-2.5 py-1 border rounded-[2px] ${sentMode ? "border-[var(--vermilion)] text-[var(--vermilion)] font-bold" : "border-[var(--line)] text-[var(--ink-3)] hover:border-[var(--ink-2)]"}`}
          >
            {sentMode ? "✓ 长难句模式" : "长难句模式"}
          </button>
        </div>
        <div className="reading-en" onClick={() => pop && setPop(null)}>
          {paragraphs.map((p, i) => (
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
        {children}
        {/* 查词气泡（位置由钳制 effect 实测修正） */}
        {pop && (
          <div className="vocab-pop" ref={popElRef} style={{ left: pop.x, top: pop.y }} onClick={(e) => e.stopPropagation()}>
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
                  {sentPop.data.fullZh && <p><b>全句通译：</b>{sentPop.data.fullZh}</p>}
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
      </PaperCard>
    </div>
  );
}
