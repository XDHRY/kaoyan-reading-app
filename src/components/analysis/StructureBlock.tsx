import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { StructureDiagram } from "./StructureDiagram";

interface Props {
  kind: "exam" | "generated";
  refId: number;
  structure: Record<string, unknown>;
}

/**
 * 全文行文结构分析块（真题/生成题通用）：
 * 文字结构 + 免费 SVG 结构速览图 + AI 水墨结构图（绘图模型，缓存）。
 */
export function StructureBlock({ kind, refId, structure }: Props) {
  const [open, setOpen] = useState(false);
  const [img, setImg] = useState<{ loading: boolean; image?: string | null; reason?: string }>({ loading: false });
  const structureImage = trpc.method.structureImage.useMutation();

  const paras = (structure.paragraphs as
    | { no: number; role: string; topic: string; keySentence?: string; keySentenceZh?: string; logic?: string }[]
    | undefined) ?? [];
  const readingTips = structure.readingTips ? String(structure.readingTips) : undefined;

  const draw = async () => {
    setImg({ loading: true });
    try {
      const r = await structureImage.mutateAsync({ kind, refId });
      setImg({ loading: false, image: r.image, reason: r.reason });
    } catch (e) {
      setImg({ loading: false, image: null, reason: e instanceof Error ? e.message : "绘图失败" });
    }
  };

  return (
    <div className="mt-8 pt-6 border-t border-[var(--line)]">
      <button onClick={() => setOpen(!open)} className="text-[15px] font-bold text-[var(--vermilion)]">
        {open ? "收起" : "查看"}全文行文结构分析 {open ? "▲" : "▼"}
      </button>
      {open && (
        <div className="mt-4 space-y-4 text-[15px]">
          <div className="rounded-[2px] border border-[var(--line)] bg-[var(--paper-deep)]/40 p-4 space-y-2">
            <p><b>篇章模式：</b>{String(structure.pattern ?? "")}</p>
            <p><b>全文主旨：</b>{String(structure.gist ?? "")}</p>
            <div>
              <div className="meta-label mb-1">论证推进路线</div>
              <p className="text-[14.5px] leading-[1.9] text-[var(--ink)]">{String(structure.logicFlow ?? "")}</p>
            </div>
            {readingTips && (
              <p className="text-[13.5px] font-bold text-[var(--bamboo)] border-t border-dashed border-[var(--line)] pt-2">
                考场读法：{readingTips}
              </p>
            )}
          </div>
          <div className="space-y-3">
            {paras.map((p) => (
              <div key={p.no} className="border-l-2 border-[var(--vermilion)] pl-3 space-y-1">
                <p><b>第{p.no}段</b> · {p.role}</p>
                <p className="text-[14px] text-[var(--ink-2)]">{p.topic}</p>
                {p.logic && <p className="text-[13px] text-[var(--bamboo)]">↳ 段间衔接：{p.logic}</p>}
                {p.keySentence && (
                  <div className="border-l border-[var(--line)] pl-2 mt-1">
                    <p className="text-[13px] italic leading-relaxed" style={{ fontFamily: "var(--font-en)" }}>{p.keySentence}</p>
                    {p.keySentenceZh && <p className="text-[12.5px] text-[var(--ink-3)] mt-0.5">{p.keySentenceZh}</p>}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 结构图：SVG 速览（免费即时） + AI 水墨图（绘图模型增强） */}
          <div className="mt-5 pt-4 border-t border-[var(--line)] space-y-4">
            <StructureDiagram
              pattern={structure.pattern ? String(structure.pattern) : undefined}
              paragraphs={paras}
            />
            <div>
              {!img.image && !img.loading && (
                <button onClick={draw} className="text-[14px] px-4 py-2 border border-[var(--ink)] rounded-[2px] hover:bg-[var(--paper-deep)]">
                  画一张水墨结构图（AI 绘图模型）
                </button>
              )}
              {img.loading && <p className="text-[13.5px] text-[var(--ink-3)]">画师研墨中……（约 30 秒）</p>}
              {img.image && (
                <div>
                  <div className="meta-label mb-2">篇章结构图 · AI 水墨</div>
                  <img src={img.image} alt="篇章结构图" className="w-full max-w-[520px] border border-[var(--line)] rounded-[2px]" />
                </div>
              )}
              {img.reason && !img.image && !img.loading && (
                <p className="text-[12.5px] text-[var(--ink-3)] mt-2">水墨图暂不可用：{img.reason}（上方速览图不受影响）</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
