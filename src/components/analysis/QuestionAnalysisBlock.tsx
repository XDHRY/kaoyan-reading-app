import { Link } from "react-router";
import {
  QTYPE_ZH,
  sopAnchor,
  type ClauseRow,
  type Crosscheck,
  type LocateItem,
  type QAItem,
  type SolveItem,
} from "@/lib/analysisTypes";

interface Props {
  qNo: number;
  qAnalysis: QAItem[];
  locateResult: LocateItem[];
  solvedItem: SolveItem;
  crosscheck: Crosscheck | null;
  clauseMap: Map<string, ClauseRow>;
}

/** 单题完整解析（真题/生成题通用）：审题 3Q → 定位 → 解题 → 方法应用卡 → 交叉验证旗标 */
export function QuestionAnalysisBlock({ qNo, qAnalysis, locateResult, solvedItem, crosscheck, clauseMap }: Props) {
  const qa = qAnalysis.find((x) => x.qNo === qNo);
  const lc = locateResult.find((x) => x.qNo === qNo);
  const flag = crosscheck && !crosscheck.skipped ? crosscheck.items.find((x) => x.qNo === qNo) : undefined;

  return (
    <div className="mt-4 pt-4 border-t border-[var(--line)] space-y-3 text-[14.5px]">
      {qa && (
        <div>
          <div className="meta-label mb-1">审题 3Q</div>
          <div className="space-y-1">
            <p>题型：<b>{qa.qTypeZh ?? QTYPE_ZH[qa.qType ?? ""] ?? qa.qType}</b>（{qa.reasoning}）</p>
            <p>题干翻译：{qa.stemZh}</p>
            <p>定位词：<b>{(qa.locators ?? []).join(" / ")}</b></p>
          </div>
        </div>
      )}
      {lc && (
        <div>
          <div className="meta-label mb-1">定位</div>
          <div className="space-y-1">
            <p>第 <b>{lc.paraNo}</b> 段 · {lc.scope}</p>
            {lc.sentence && (
              <p className="text-[13.5px] text-[var(--ink-2)] italic border-l-2 border-[var(--vermilion)] pl-2" style={{ fontFamily: "var(--font-en)" }}>
                {lc.sentence}
              </p>
            )}
            {lc.sentenceZh && <p className="text-[13.5px] text-[var(--ink-3)]">{lc.sentenceZh}</p>}
          </div>
        </div>
      )}
      <div>
        <div className="meta-label mb-1">解题</div>
        <p>
          答案 <b className="text-[var(--vermilion)] text-[16px]">{solvedItem.answer}</b>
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

        {/* 交叉验证：第二模型陪审团旗标 */}
        {flag && (
          <div
            className={`mt-3 rounded-[2px] border px-3 py-2 text-[13px] leading-relaxed ${
              flag.agree
                ? "border-[var(--bamboo)]/50 bg-[var(--bamboo)]/5 text-[var(--ink-2)]"
                : "border-[var(--vermilion)]/60 bg-[var(--vermilion)]/5"
            }`}
          >
            {flag.agree ? (
              <span>⚑ 交叉验证：第二模型独立解题同为 <b>{flag.crossAnswer}</b>，结论互证。</span>
            ) : (
              <span>
                ⚑ <b className="text-[var(--vermilion)]">交叉验证分歧</b>：第二模型独立解题选 <b className="text-[var(--vermilion)]">{flag.crossAnswer}</b>
                {flag.why && <> — {flag.why}</>}
                <span className="block mt-1 text-[var(--ink-3)]">请以定位证据原文为准，对照两路推理自行裁断。</span>
              </span>
            )}
          </div>
        )}
        {crosscheck?.skipped && (
          <p className="mt-3 text-[12px] text-[var(--ink-3)]">⚑ 交叉验证本次跳过（{crosscheck.reason}）</p>
        )}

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
  );
}
