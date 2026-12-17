import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { useUser } from "@/hooks/useUser";
import { OnboardingTour } from "@/components/OnboardingTour";
import { Seal } from "@/components/ink/Seal";
import { Reveal, CountUp } from "@/components/ink/motion";
import { CinematicLandscape } from "@/components/cinematic/CinematicLandscape";
import { ScrollPrelude } from "@/components/cinematic/ScrollPrelude";
import { SOP_STEPS } from "@contracts/types";

const CN_NUM = ["壹", "贰", "叁", "肆", "伍", "陆"];
const GATES = [
  { to: "/library", title: "真题藏卷", en: "THE ARCHIVE", desc: "循年而入，逐篇精读", glyph: "藏", art: "gate-library" },
  { to: "/wrong", title: "错题重修", en: "REVISION", desc: "旧错不复，疑义再析", glyph: "省", art: "gate-wrong" },
  { to: "/vocab", title: "拾词成章", en: "VOCABULARY", desc: "一词一卡，温故知新", glyph: "词", art: "gate-vocab" },
  { to: "/insight", title: "顿悟小室", en: "INSIGHTS", desc: "记下豁然贯通的一刻", glyph: "悟", art: "gate-insight" },
  { to: "/essay", title: "作文工坊", en: "COMPOSITION", desc: "从句到篇，亲手立言", glyph: "文", art: "gate-essay" },
  { to: "/generate", title: "AI 拟题", en: "GENERATION", desc: "以新篇检验旧方法", glyph: "拟", art: "gate-generate" },
];

/** 章首图：每卷起笔先见一景，上下羽化入纸/入夜，移动端自动降档 */
function ChapterArt({ name, caption, en, dark = false }: { name: string; caption: string; en: string; dark?: boolean }) {
  return (
    <Reveal className={`chapter-art ${dark ? "is-dark" : ""}`}>
      <picture>
        <source media="(max-width: 767px)" srcSet={`/art/${name}-640w.webp`} />
        <img src={`/art/${name}-1600w.webp`} srcSet={`/art/${name}-1024w.webp 1024w, /art/${name}-1600w.webp 1600w`} sizes="100vw" alt="" loading="lazy" decoding="async" />
      </picture>
      <span className="chapter-art-caption"><b>{caption}</b><i>{en}</i></span>
    </Reveal>
  );
}

function LedgerStat({ label, value, suffix, accent = false }: { label: string; value?: number; suffix?: string; accent?: boolean }) {
  return (
    <div className="ledger-stat">
      <span>{label}</span>
      <strong className={accent ? "is-cinnabar" : ""}>
        {value === undefined ? "—" : <CountUp value={value} />}
        {suffix && <small>{suffix}</small>}
      </strong>
    </div>
  );
}

export default function Home() {
  const { user } = useUser();
  const { data: stats } = trpc.agent.stats.useQuery(undefined, { enabled: !!user });
  const { data: passages } = trpc.passage.list.useQuery();
  const { data: siteInfo } = trpc.auth.siteInfo.useQuery(undefined, { staleTime: 60_000 });
  const [activeStep, setActiveStep] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);

  const nextPassage = (passages ?? [])[0];
  const lastPassage = passages?.find((p) => p.id === stats?.lastPassageId);
  const startPassage = lastPassage ?? nextPassage;
  const announcement = siteInfo?.announcement ?? "";
  const annTitle = announcement.match(/^【[^】]*】/)?.[0] ?? "";
  const annBody = announcement.slice(annTitle.length).replace(/\s+/g, " ").trim();
  const annDigest = annBody.length > 86 ? `${annBody.slice(0, 86)}……` : annBody;

  return (
    <div className="home-cinema">
      <OnboardingTour />
      <ScrollPrelude />

      <section className="cinema-scroll" aria-labelledby="home-title">
        <div className={`cinema-sticky ${sceneReady ? "is-ready" : ""}`}>
          <CinematicLandscape onReady={() => setSceneReady(true)} />
          <div className="cinema-shade" aria-hidden="true" />
          <div className="gold-motes" aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}
          </div>

          <div className="cinema-content">
            <div className="cinema-eyebrow hero-reveal">
              <span>考研英语一 · 传统阅读</span>
              <i />
              <span>二〇一〇 — 二〇二六</span>
            </div>

            <h1 id="home-title" className="cinema-title" aria-label="纸上功夫">
              <span className="title-line">
                {"纸上".split("").map((char, i) => <b key={char} style={{ "--i": i } as React.CSSProperties}>{char}</b>)}
              </span>
              <span className="title-line title-gold">
                {"功夫".split("").map((char, i) => <b key={char} style={{ "--i": i + 2 } as React.CSSProperties}>{char}</b>)}
              </span>
            </h1>

            <div className="cinema-intro hero-reveal delay-2">
              <p className="cinema-declaration">把阅读，练成一门功夫。</p>
              <p>审题有章法，定位有出处，拆解有笔路。<br />在六十八篇真题里，完成一场由浅入深的修行。</p>
              <div className="cinema-actions">
                {startPassage ? (
                  <Link to={`/practice/${startPassage.id}`} className="cinema-cta">
                    <span>{lastPassage ? "续读旧卷" : "开卷入境"}</span>
                    <i aria-hidden="true">↗</i>
                  </Link>
                ) : <Link to="/library" className="cinema-cta"><span>进入真题藏卷</span><i>↗</i></Link>}
                <Link to="/guide" className="cinema-text-link">先观六步法 <span>→</span></Link>
              </div>
            </div>

            <div className="cinema-colophon" aria-hidden="true">
              <span>读</span><span>书</span><span>破</span><span>万</span><span>卷</span>
              <i />
              <small>其义自见</small>
            </div>
            <div className="cinema-seal hero-reveal delay-3">
              <Seal size={94} seed="cinema-hero" text="纸上功夫·考研阅读" center="阅" animate />
            </div>

            <div className="cinema-foot hero-reveal delay-3">
              <div><small>本卷所藏</small><strong>{passages?.length ?? "—"}<em>篇真题</em></strong></div>
              <div><small>修行之法</small><strong>六<em>步章法</em></strong></div>
              <a href="#prologue" className="unroll-cue"><span>向下展卷</span><i aria-hidden="true" /></a>
            </div>
          </div>
          <div className="scroll-meter" aria-hidden="true"><span>卷首</span><i /><small>SCROLL TO UNROLL</small></div>
        </div>
      </section>

      <section id="prologue" className="prologue-section">
        <ChapterArt name="chapter-mountain" caption="卷一 · 见山" en="BEHOLD THE MOUNTAIN" />
        <div className="wide-container">
          {announcement && (
            <Link to="/tickets?tab=notices" className="prologue-notice">
              <span>卷首告示</span><p><b>{annTitle}</b> {annDigest}</p><i>阅全文 ↗</i>
            </Link>
          )}
          <div className="prologue-grid">
            <Reveal className="prologue-copy">
              <div className="chapter-kicker">卷一 · 见山</div>
              <h2>不是多做一个题，<br />是读懂<span>为什么。</span></h2>
              <p>每一道题都留下行踪：从题干的关键词，回到原文的句与段；从一次误选，回到思路转折的地方。纸上有文章，笔下有证据。</p>
              <Link to="/sop" className="brush-underlink">先看完整方法图谱 <span>→</span></Link>
            </Reveal>
            <Reveal delay={0.12} className="study-ledger">
              <div className="ledger-heading"><span>你的修行簿</span><small>{user ? `${user.name} · 今日可读` : "签到后，笔墨才有来处"}</small></div>
              <div className="ledger-grid">
                <LedgerStat label="已读篇章" value={stats?.donePassages} suffix={stats ? ` / ${stats.totalPassages}` : " 篇"} />
                <LedgerStat label="答题正确率" value={stats?.accuracy} suffix="%" accent />
                <LedgerStat label="待重修错题" value={stats?.wrongOpen} suffix=" 道" />
                <LedgerStat label="连续学习" value={stats?.streak} suffix=" 天" />
              </div>
              <div className="ledger-foot"><span>STUDY LEDGER</span><i /><span>数据随笔迹生长</span></div>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="method-cinema" aria-labelledby="method-title">
        <div className="method-art" aria-hidden="true" />
        <div className="wide-container method-layout">
          <div className="method-intro">
            <div className="chapter-kicker light">卷二 · 入法</div>
            <h2 id="method-title">六步，<br />步步有<span>回响。</span></h2>
            <p>把缥缈的语感，落成可以反复践行的笔路。</p>
            <div className="method-active-char" aria-hidden="true">{CN_NUM[activeStep]}</div>
            <div className="method-active-caption"><span>0{activeStep + 1}</span>{SOP_STEPS[activeStep]?.nameEn}</div>
          </div>
          <div className="method-steps">
            {SOP_STEPS.map((step, i) => (
              <Reveal key={step.id} delay={Math.min(i * 0.06, 0.3)}>
                <Link
                  to={`/sop#${step.id}`}
                  className={`method-step ${activeStep === i ? "is-active" : ""}`}
                  onMouseEnter={() => setActiveStep(i)}
                  onFocus={() => setActiveStep(i)}
                >
                  <span className="step-index">0{i + 1}</span>
                  <span className="step-name"><small>{step.nameEn}</small><strong>{step.name}</strong></span>
                  <span className="step-brush" aria-hidden="true" />
                  <span className="step-arrow" aria-hidden="true">↗</span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="gates-section" aria-labelledby="gates-title">
        <ChapterArt name="chapter-journey" caption="卷三 · 修行" en="THE LONG JOURNEY" />
        <div className="wide-container gates-body">
          <div className="gates-heading">
            <Reveal>
              <div className="chapter-kicker">卷三 · 修行</div>
              <h2 id="gates-title">六种去处，<br />各自<span>有功。</span></h2>
            </Reveal>
            <Reveal delay={0.1} className="continue-scroll">
              <span className="continue-label">CONTINUE READING</span>
              {lastPassage ? (
                <><p>上次读至</p><strong>{lastPassage.year}<small> 年 · Text {lastPassage.textNo}</small></strong></>
              ) : (
                <><p>新卷初展</p><strong>从第一篇，<small>写下第一笔。</small></strong></>
              )}
              {startPassage && <Link to={`/practice/${startPassage.id}`}>回到文章 <span>↗</span></Link>}
            </Reveal>
          </div>
          <div className="gate-list">
            {GATES.map((gate, i) => (
              <Reveal key={gate.to} delay={Math.min(i * 0.055, 0.25)}>
                <Link to={gate.to} className="study-gate" style={{ "--gate-art": `url(/art/${gate.art}-640w.webp)` } as React.CSSProperties}>
                  <span className="gate-number">{String(i + 1).padStart(2, "0")}</span>
                  <span className="gate-glyph" aria-hidden="true">{gate.glyph}</span>
                  <span className="gate-title"><small>{gate.en}</small><strong>{gate.title}</strong></span>
                  <span className="gate-desc">{gate.desc}</span>
                  <span className="gate-arrow" aria-hidden="true">↗</span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="home-finale">
        <Reveal className="finale-content">
          <img className="finale-seal-img" src="/art/seal-gongfu-640w.webp" alt="纸上功夫·朱砂印" width="92" height="92" loading="lazy" decoding="async" />
          <span>操千曲而后晓声，观千剑而后识器</span>
          <h2>下一笔，落在真题里。</h2>
          <Link to={startPassage ? `/practice/${startPassage.id}` : "/library"} className="finale-link">现在开卷 <i>→</i></Link>
        </Reveal>
      </section>
    </div>
  );
}
