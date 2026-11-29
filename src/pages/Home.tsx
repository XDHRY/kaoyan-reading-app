import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { useUser } from "@/hooks/useUser";
import { OnboardingTour } from "@/components/OnboardingTour";
import { Seal } from "@/components/ink/Seal";
import { BrushTitle, PaperCard, InkDivider } from "@/components/ink/decor";
import { InkLandscape } from "@/components/ink/InkLandscape";
import { BrushIn, Reveal, CountUp } from "@/components/ink/motion";
import { SOP_STEPS } from "@contracts/types";

const CN_NUM = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌"];

function StatCell({
  label,
  value,
  unit,
  vermilion = false,
}: {
  label: string;
  value: number | undefined;
  unit?: string;
  vermilion?: boolean;
}) {
  return (
    <div className="relative px-4 md:px-6 py-7 text-center hairline-r last:border-r-0">
      <div className="meta-label mb-3">{label}</div>
      <div
        className="text-[40px] md:text-[48px] leading-none font-black tabular-nums"
        style={{ color: vermilion ? "var(--vermilion)" : "var(--ink)" }}
      >
        {value === undefined ? "—" : <CountUp value={value} />}
        {unit && <span className="text-[14px] text-[var(--ink-3)] ml-1.5 font-normal">{unit}</span>}
      </div>
    </div>
  );
}

export default function Home() {
  const { user } = useUser();
  const { data: stats } = trpc.agent.stats.useQuery(undefined, { enabled: !!user });
  const { data: passages } = trpc.passage.list.useQuery();
  const { data: siteInfo } = trpc.auth.siteInfo.useQuery(undefined, { staleTime: 60_000 });

  const nextPassage = (passages ?? [])[0];
  const lastPassage = passages?.find((p) => p.id === stats?.lastPassageId);
  const startPassage = lastPassage ?? nextPassage;

  const announcement = siteInfo?.announcement ?? "";
  const annTitle = announcement.match(/^【[^】]*】/)?.[0] ?? "";
  const annBody = announcement.slice(annTitle.length).replace(/\s+/g, " ").trim();
  const annDigest = annBody.length > 72 ? `${annBody.slice(0, 72)}……` : annBody;

  return (
    <div>
      <OnboardingTour />

      {/* 首屏 · 活山水长卷：近崖孤松、三段远山、流雾飞鸟，全是代码笔墨 */}
      <section className="hero-stage -mx-4 md:-mx-8 -mt-8 mb-12 overflow-hidden">
        <InkLandscape className="hero-landscape" />
        <div className="hero-fade-bottom" />
        <div className="relative z-10 min-h-[calc(86svh-4rem)] px-6 md:px-14 lg:px-20 pt-14 md:pt-20 pb-10 flex flex-col">
          <div className="flex-1 grid md:grid-cols-[1fr_auto] gap-10 items-center">
            <div className="max-w-[780px]">
              <BrushIn>
                <div className="flex items-center gap-4 mb-7">
                  <span className="inline-block h-px w-12 bg-[var(--vermilion)]" />
                  <span className="meta-label">KAOYAN ENGLISH I · 2010—2026</span>
                </div>
              </BrushIn>
              <BrushIn delay={0.12}>
                <h1 className="hero-title text-[68px] sm:text-[82px] md:text-[126px] lg:text-[146px]">
                  纸上<span className="text-[var(--vermilion-deep)]">功夫</span>
                </h1>
              </BrushIn>
              <BrushIn delay={0.26}>
                <p className="mt-6 text-[21px] md:text-[27px] font-bold tracking-[0.16em] text-[var(--ink-2)]">
                  六步审题答题法，AI 全程陪跑
                </p>
                <p className="mt-3 max-w-[520px] text-[14.5px] md:text-[15.5px] leading-loose text-[var(--ink-3)]">
                  把每一篇真题读成一幅有章法的长卷。定位有出处，拆解有笔路，错题有回响。
                </p>
              </BrushIn>
              <BrushIn delay={0.4} className="mt-9 flex flex-wrap items-center gap-4">
                {startPassage && (
                  <Link to={`/practice/${startPassage.id}`} className="ink-btn ink-btn-primary">
                    {lastPassage ? "展卷 · 接着练" : "开卷 · 从真题开始"}
                    <span aria-hidden>→</span>
                  </Link>
                )}
                <Link to="/guide" className="ink-btn ink-btn-ghost">
                  先读方法指南
                </Link>
              </BrushIn>
            </div>

            <BrushIn delay={0.52} className="hidden md:flex items-center gap-9 pr-2 lg:pr-8">
              <div className="hero-side-note select-none" aria-hidden>
                读书破万卷 · 下笔如有神
              </div>
              <div className="ink-orbit relative w-[176px] h-[176px] flex items-center justify-center">
                <span className="absolute inset-3 rounded-full border border-dashed border-[var(--line)]" aria-hidden />
                <Seal size={112} seed="home-hero" text="考研阅读·纸上功夫" center="阅" animate />
              </div>
            </BrushIn>
          </div>

          <BrushIn delay={0.72} className="mt-12 flex items-end justify-between">
            <div className="meta-label hidden sm:block">A LIVING INK SCROLL · 以墨为骨，以纸为息</div>
            <a href="#study-scroll" className="scroll-cue flex flex-col items-center gap-1 text-[var(--ink-3)] text-[12px] tracking-[0.25em]">
              展卷
              <span aria-hidden className="text-[17px]">↓</span>
            </a>
          </BrushIn>
        </div>
      </section>

      <div id="study-scroll" className="scroll-mt-24">
        {announcement && (
          <Reveal>
            <Link to="/tickets?tab=notices" className="block mb-9 group" aria-label="查看公告全文">
              <PaperCard frame className="paper-lift px-5 py-3.5 flex items-center gap-3 group-hover:border-[var(--vermilion)]">
                <span className="shrink-0 text-[12px] px-2 py-0.5 bg-[var(--vermilion)] text-[var(--paper)] rounded-[2px] font-bold">公告</span>
                <p className="text-[14.5px] leading-relaxed truncate min-w-0 flex-1">
                  {annTitle && <span className="font-bold">{annTitle} </span>}
                  {annDigest}
                </p>
                <span className="shrink-0 text-[12px] text-[var(--ink-3)] transition-colors group-hover:text-[var(--vermilion)]">公告榜 →</span>
              </PaperCard>
            </Link>
          </Reveal>
        )}

        {/* 学习进度 · 一方装裱数据卷 */}
        <Reveal>
          <PaperCard frame className="mb-14 bg-[var(--paper)]/80">
            <div className="grid grid-cols-2 md:grid-cols-4">
              <StatCell label="已练篇章" value={stats?.donePassages} unit={stats ? `/ ${stats.totalPassages}` : ""} />
              <StatCell label="答题正确率" value={stats?.accuracy} unit="%" vermilion />
              <StatCell label="待攻克错题" value={stats?.wrongOpen} unit="道" />
              <StatCell label="连续学习" value={stats?.streak} unit="天" />
            </div>
          </PaperCard>
        </Reveal>

        {/* 六步长卷 */}
        <Reveal>
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <div className="meta-label mb-2">METHOD · 审题答题的笔路</div>
              <BrushTitle as="h2" className="text-[28px] md:text-[34px]" vermilion>做题六步图谱</BrushTitle>
            </div>
            <Link to="/sop" className="text-[14px] text-[var(--vermilion)] hover:underline shrink-0 pb-1">展开全图 →</Link>
          </div>
        </Reveal>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-14">
          {SOP_STEPS.map((s, i) => (
            <Reveal key={s.id} delay={Math.min(i * 0.06, 0.3)}>
              <Link to={`/sop#${s.id}`} className="sop-tile paper-lift block h-full border border-[var(--line)] bg-[var(--paper)] rounded-[2px] p-6">
                <span className="sop-num" aria-hidden>{CN_NUM[i]}</span>
                <div className="relative">
                  <div className="meta-label mb-5">{String(i + 1).padStart(2, "0")} · {s.nameEn}</div>
                  <div className="text-[23px] font-black tracking-wide">{s.name}</div>
                  <div className="sop-inkline h-[2px] bg-[var(--ink-2)] mt-5" />
                </div>
              </Link>
            </Reveal>
          ))}
        </div>

        <div className="grid lg:grid-cols-5 gap-7">
          <Reveal className="lg:col-span-2">
            <PaperCard frame className="p-7 h-full flex flex-col justify-between min-h-[300px]">
              <div>
                <div className="meta-label mb-5">CONTINUE · 继续学习</div>
                {lastPassage ? (
                  <>
                    <p className="text-[14px] text-[var(--ink-3)] mb-2">上次读到</p>
                    <p className="hero-title text-[46px] md:text-[54px]">{lastPassage.year}<span className="text-[24px] ml-1">年</span></p>
                    <p className="text-[22px] font-bold mt-1">Text {lastPassage.textNo}</p>
                  </>
                ) : (
                  <>
                    <p className="hero-title text-[42px] leading-snug mb-4">开卷有益</p>
                    <p className="text-[14.5px] text-[var(--ink-2)] leading-loose">
                      还没有做题记录。从最新一年真题开始，跟着 SOP 六步走一遍。
                    </p>
                  </>
                )}
              </div>
              {startPassage && (
                <Link to={`/practice/${startPassage.id}`} className="ink-btn ink-btn-primary mt-8 self-start">
                  {lastPassage ? "接着练" : `从 ${startPassage.year} 年 Text ${startPassage.textNo} 开始`}<span aria-hidden>→</span>
                </Link>
              )}
            </PaperCard>
          </Reveal>

          <Reveal delay={0.1} className="lg:col-span-3">
            <PaperCard className="p-7 h-full">
              <div className="meta-label mb-5">SHORTCUTS · 快捷入口</div>
              <div className="grid sm:grid-cols-2 gap-x-7">
                {[
                  { to: "/library", t: "真题库", d: "68 篇全文", glyph: "卷" },
                  { to: "/wrong", t: "错题本", d: "重练攻克", glyph: "改" },
                  { to: "/vocab", t: "生词本", d: "卡片复习", glyph: "词" },
                  { to: "/stats", t: "学习统计", d: "趋势与雷达", glyph: "绩" },
                  { to: "/generate", t: "AI 出题", d: "即出即练", glyph: "拟" },
                  { to: "/guide", t: "方法指南", d: "零基础说明", glyph: "法" },
                ].map((x) => (
                  <Link key={x.to} to={x.to} className="group flex items-center gap-4 py-3.5 border-b border-[var(--line)]">
                    <span className="w-9 h-9 shrink-0 border border-[var(--line)] rounded-full flex items-center justify-center text-[15px] text-[var(--ink-3)] transition-all duration-500 group-hover:border-[var(--vermilion)] group-hover:text-[var(--vermilion)] group-hover:rotate-[-8deg]">
                      {x.glyph}
                    </span>
                    <span className="font-bold text-[17px] group-hover:text-[var(--vermilion)] transition-colors">{x.t}</span>
                    <span className="ml-auto text-[12.5px] text-[var(--ink-3)]">{x.d}</span>
                    <span className="text-[var(--ink-3)] transition-transform duration-500 group-hover:translate-x-1 group-hover:text-[var(--vermilion)]" aria-hidden>→</span>
                  </Link>
                ))}
              </div>
            </PaperCard>
          </Reveal>
        </div>

        <InkDivider className="mt-16" />
        <p className="text-center text-[13px] text-[var(--ink-3)] mt-5 tracking-wide">
          「操千曲而后晓声，观千剑而后识器」—— 先读 <Link to="/guide" className="text-[var(--vermilion)] hover:underline">方法指南</Link>，再进真题。
        </p>
      </div>
    </div>
  );
}
