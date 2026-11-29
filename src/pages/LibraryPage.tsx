import { useMemo, useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { StatusDot } from "@/components/ink/decor";
import { Reveal } from "@/components/ink/motion";
import { useUser } from "@/hooks/useUser";

export default function LibraryPage() {
  const { user } = useUser();
  const { data: passages, isLoading } = trpc.passage.list.useQuery();
  const { data: stats } = trpc.agent.stats.useQuery(undefined, {
    enabled: !!user,
  });
  const [yearFilter, setYearFilter] = useState<number | 0>(0);

  const years = useMemo(() => [...new Set((passages ?? []).map((p) => p.year))].sort((a, b) => b - a), [passages]);
  const shown = (passages ?? []).filter((p) => yearFilter === 0 || p.year === yearFilter);
  const volumes = useMemo(() => years.filter((y) => yearFilter === 0 || y === yearFilter).map((year) => ({
    year,
    items: shown.filter((p) => p.year === year).sort((a, b) => a.textNo - b.textNo),
    note: shown.find((p) => p.year === year)?.verifyNote,
  })), [years, shown, yearFilter]);

  return (
    <div className="archive-page">
      <section className="archive-hero">
        <div className="archive-hero-sun" aria-hidden="true" />
        <div className="archive-hero-character" aria-hidden="true">藏</div>
        <div className="archive-hero-copy">
          <div className="chapter-kicker light">卷四 · 真题藏卷</div>
          <h1>十七年文章，<br /><span>在此等一位读者。</span></h1>
          <p>REAL EXAMS · ENGLISH I · 2010—2026</p>
        </div>
        <div className="archive-count"><strong>{passages?.length ?? "—"}</strong><span>篇文章<br />三百四十道题</span></div>
        <div className="archive-hero-note" aria-hidden="true">每一篇，都是一次重新理解世界的机会</div>
      </section>

      <div className="archive-year-index" aria-label="按年份筛选">
        <button onClick={() => setYearFilter(0)} className={yearFilter === 0 ? "is-active" : ""}><span>全卷</span><small>ALL</small></button>
        {years.map((year) => (
          <button key={year} onClick={() => setYearFilter(year)} className={yearFilter === year ? "is-active" : ""}><span>{year}</span><small>年卷</small></button>
        ))}
      </div>

      <div className="archive-subhead">
        <span>{yearFilter === 0 ? "按年编次 · 由近及远" : `${yearFilter} 年卷 · 四篇全文`}</span>
        {stats && <span>你已读完 {stats.donePassages} / {stats.totalPassages} 篇</span>}
      </div>

      {isLoading && <p className="text-[var(--ink-3)] py-16">正在开启藏卷……</p>}

      <div className="archive-volumes">
        {volumes.map((volume, vi) => (
          <Reveal key={volume.year} delay={Math.min(vi * 0.04, 0.2)} className="archive-volume">
            <div className="archive-year-mark"><small>年卷</small><strong>{volume.year}</strong><i /></div>
            <div className="archive-texts">
              {volume.note && <p className="archive-note">△ {volume.note}<span>本年四篇同源说明</span></p>}
              {volume.items.map((p) => (
                <Link key={p.id} to={`/practice/${p.id}`} className="archive-entry">
                  <span className="archive-text-no"><small>TEXT</small><strong>0{p.textNo}</strong></span>
                  <span className="archive-entry-title"><strong>英语一 · 传统阅读</strong><small>{p.paraCount} 个自然段 · 五道题 · 全文精读</small></span>
                  <span className="archive-verified"><StatusDot ok={p.verifyStatus === "verified"} warn={p.verifyStatus !== "verified"} />{p.verifyStatus === "verified" ? "双源校验" : "单源收录"}</span>
                  <span className="archive-open">展卷 <i>↗</i></span>
                </Link>
              ))}
            </div>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
