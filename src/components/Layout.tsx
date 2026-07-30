import { useEffect } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Seal } from "@/components/ink/Seal";
import { ModelSwitcher } from "@/components/ModelSwitcher";

const NAV = [
  { to: "/", label: "仪表盘", end: true },
  { to: "/sop", label: "SOP 图谱" },
  { to: "/library", label: "真题库" },
  { to: "/generate", label: "AI 出题" },
  { to: "/prompts", label: "提示词" },
  { to: "/guide", label: "方法指南" },
  { to: "/settings", label: "设置" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();

  useEffect(() => {
    document.body.classList.add("paper-grain");
    return () => document.body.classList.remove("paper-grain");
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="min-h-screen">
      {/* 顶栏 */}
      <header className="sticky top-0 z-50 bg-[var(--paper)]/95 backdrop-blur-sm hairline-b">
        <div className="max-w-[1400px] mx-auto px-4 md:px-8 h-16 flex items-center gap-4 md:gap-8">
          <Link to="/" className="flex items-center gap-3 shrink-0">
            <Seal size={40} seed="brand" text="考研阅读" center="阅" />
            <div className="leading-tight">
              <div className="font-bold text-[17px] tracking-wide">考研传统阅读</div>
              <div className="meta-label">PAPER · INK · METHOD</div>
            </div>
          </Link>
          <nav className="flex-1 flex items-center gap-1 overflow-x-auto">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `px-3 py-1.5 text-[15px] whitespace-nowrap rounded-[2px] transition-colors ${
                    isActive
                      ? "text-[var(--vermilion)] font-bold border-b-2 border-[var(--vermilion)]"
                      : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden lg:block shrink-0">
            <ModelSwitcher />
          </div>
        </div>
        {/* 窄屏模型选择 */}
        <div className="lg:hidden px-4 pb-2 flex justify-end">
          <ModelSwitcher />
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-4 md:px-8 py-8">{children}</main>

      <footer className="hairline-b border-t border-[var(--line)] mt-16">
        <div className="max-w-[1400px] mx-auto px-4 md:px-8 py-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="meta-label">KAOYAN READING · SOP COACH</span>
            <p className="text-[13px] text-[var(--ink-3)] mt-1">
              真题语料仅供个人学习使用 · 2010–2026 英语一 · 68 篇 · 340 题
            </p>
          </div>
          <Seal size={64} seed="footer" text="纸上功夫·慎思笃行" center="悟" />
        </div>
      </footer>
    </div>
  );
}
