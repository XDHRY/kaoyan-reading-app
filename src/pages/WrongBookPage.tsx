import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { useUser } from "@/hooks/useUser";
import { BrushTitle, InkReveal, PaperCard } from "@/components/ink/decor";
import { Seal } from "@/components/ink/Seal";

const TYPE_ZH: Record<string, string> = {
  example: "例证题", attitude: "态度题", vocab: "语义题", cause: "因果题",
  viewpoint: "观点题", detail: "细节题", infer: "推断题", main: "主旨题", unknown: "未分类",
};

interface WrongRow {
  id: number;
  source: "exam" | "generated";
  refId: number;
  qNo: number;
  qType: string;
  stem: string;
  options: string[];
  correctAnswer: string;
  myAnswer: string;
  mastered: boolean;
  attempts: number;
  year: number | null;
  textNo: number | null;
}

export default function WrongBookPage() {
  const { user } = useUser();
  const [tab, setTab] = useState<"open" | "mastered">("open");
  const [typeFilter, setTypeFilter] = useState("");
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [result, setResult] = useState<Record<number, { ok: boolean; correctAnswer: string }>>({});
  const retry = trpc.wrong.retry.useMutation();
  const unmaster = trpc.wrong.unmaster.useMutation();
  const remove = trpc.wrong.remove.useMutation();

  const { data, refetch } = trpc.wrong.list.useQuery(
    { userId: user?.id ?? 0, mastered: tab === "mastered" },
    { enabled: !!user },
  );

  const rows = ((data ?? []) as WrongRow[]).filter((r) => !typeFilter || r.qType === typeFilter);
  const types = Array.from(new Set(((data ?? []) as WrongRow[]).map((r) => r.qType)));

  const doRetry = async (id: number) => {
    const ans = picked[id];
    if (!ans) return;
    const r = await retry.mutateAsync({ id, answer: ans as "A" | "B" | "C" | "D" });
    setResult((m) => ({ ...m, [id]: r }));
    if (r.ok) await refetch();
  };

  return (
    <div>
      <InkReveal>
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <BrushTitle as="h1" className="text-[34px]">错题本</BrushTitle>
            <p className="text-[14px] text-[var(--ink-3)] mt-2">
              练习中做错的题自动入册。重练做对即盖「已掌握」印——错题不过夜。
            </p>
          </div>
          <Seal size={72} seed="wrongbook" text="知错能改" center="改" />
        </div>
      </InkReveal>

      {/* 筛选 */}
      <div className="flex items-center gap-2 mt-6 flex-wrap">
        <button
          onClick={() => setTab("open")}
          className={`px-4 py-1.5 text-[14px] border rounded-[2px] ${tab === "open" ? "border-[var(--vermilion)] text-[var(--vermilion)] font-bold" : "border-[var(--line)]"}`}
        >待攻克</button>
        <button
          onClick={() => setTab("mastered")}
          className={`px-4 py-1.5 text-[14px] border rounded-[2px] ${tab === "mastered" ? "border-[var(--bamboo)] text-[var(--bamboo)] font-bold" : "border-[var(--line)]"}`}
        >已掌握</button>
        <span className="w-px h-5 bg-[var(--line)] mx-1" />
        <button
          onClick={() => setTypeFilter("")}
          className={`px-3 py-1 text-[13px] border rounded-[2px] ${!typeFilter ? "border-[var(--ink)] font-bold" : "border-[var(--line)]"}`}
        >全部题型</button>
        {types.map((t) => (
          <button
            key={t}
            onClick={() => setTypeFilter(t)}
            className={`px-3 py-1 text-[13px] border rounded-[2px] ${typeFilter === t ? "border-[var(--ink)] font-bold" : "border-[var(--line)]"}`}
          >{TYPE_ZH[t] ?? t}</button>
        ))}
      </div>

      {/* 列表 */}
      <div className="mt-6 space-y-4">
        {rows.map((w) => {
          const r = result[w.id];
          const done = w.mastered || r?.ok;
          return (
            <PaperCard key={w.id} className={done ? "opacity-80" : ""}>
              <div className="flex items-center gap-2 flex-wrap text-[13px]">
                <span className="meta-label border border-[var(--line)] px-1.5 py-0.5">
                  {w.source === "exam" ? `${w.year}年 · Text ${w.textNo}` : "AI 模拟题"}
                </span>
                <span className="meta-label border border-[var(--line)] px-1.5 py-0.5">第 {w.qNo} 题</span>
                <span className="meta-label text-[var(--bamboo)]">{TYPE_ZH[w.qType] ?? w.qType}</span>
                {w.attempts > 0 && <span className="meta-label text-[var(--ink-3)]">已重练 {w.attempts} 次</span>}
                {done && <span className="meta-label text-[var(--paper)] bg-[var(--bamboo)] px-1.5 py-0.5">已掌握</span>}
              </div>
              <p className="reading-en mt-3 !text-[17px]">{w.stem}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-3">
                {w.options.map((o, i) => {
                  const label = "ABCD"[i];
                  const isPicked = picked[w.id] === label;
                  const showRight = r && label === r.correctAnswer;
                  const showWrong = r && isPicked && !r.ok;
                  return (
                    <button
                      key={label}
                      disabled={!!r || w.mastered}
                      onClick={() => setPicked((m) => ({ ...m, [w.id]: label }))}
                      className={`text-left px-3 py-2 border rounded-[2px] text-[14px] transition-colors ${
                        showRight ? "border-[var(--bamboo)] bg-[var(--bamboo)]/10 font-bold"
                        : showWrong ? "border-[var(--vermilion)] bg-[var(--vermilion)]/10"
                        : isPicked ? "border-[var(--ink)] bg-[var(--paper-deep)]"
                        : "border-[var(--line)] hover:border-[var(--ink-2)]"
                      }`}
                    >
                      <span className="font-bold mr-1.5">{label}.</span>{o}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-3 mt-3 flex-wrap">
                {!w.mastered && !r && (
                  <button
                    onClick={() => doRetry(w.id)}
                    disabled={!picked[w.id] || retry.isPending}
                    className="px-4 py-1.5 bg-[var(--ink)] text-[var(--paper)] rounded-[2px] text-[14px] disabled:opacity-40"
                  >提交重练</button>
                )}
                {r && (
                  <span className={`text-[14px] font-bold ${r.ok ? "text-[var(--bamboo)]" : "text-[var(--vermilion)]"}`}>
                    {r.ok ? "✓ 做对了，已盖「已掌握」印" : `✗ 还是不对，正确答案是 ${r.correctAnswer}，再想想`}
                  </span>
                )}
                <span className="text-[13px] text-[var(--ink-3)]">
                  上次错选 {w.myAnswer} · 正确答案 {r || w.mastered ? w.correctAnswer : "？（先自己作答）"}
                </span>
                <span className="flex-1" />
                {w.source === "exam" && (
                  <Link to={`/practice/${w.refId}`} className="text-[13px] underline underline-offset-4 text-[var(--ink-3)]">
                    回到原篇
                  </Link>
                )}
                {w.mastered && (
                  <button onClick={async () => { await unmaster.mutateAsync({ id: w.id }); await refetch(); }}
                    className="text-[13px] underline underline-offset-4 text-[var(--ink-3)]">撤销掌握</button>
                )}
                <button
                  onClick={async () => { if (confirm("移出错题本？")) { await remove.mutateAsync({ id: w.id }); await refetch(); } }}
                  className="text-[13px] underline underline-offset-4 text-[var(--vermilion)]">移出</button>
              </div>
            </PaperCard>
          );
        })}
        {rows.length === 0 && (
          <div className="text-center py-16 text-[var(--ink-3)]">
            <Seal size={80} seed="wrong-empty" text="无错一身轻" center="善" />
            <p className="mt-4">{tab === "open" ? "没有待攻克的错题——去做一篇真题试试身手" : "还没有掌握的错题"}</p>
            {tab === "open" && (
              <Link to="/library" className="inline-block mt-4 px-5 py-2 bg-[var(--ink)] text-[var(--paper)] rounded-[2px] print-shadow">
                去真题库
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
