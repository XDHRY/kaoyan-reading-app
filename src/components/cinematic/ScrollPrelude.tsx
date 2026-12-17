import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export function ScrollPrelude() {
  const [show, setShow] = useState(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    return sessionStorage.getItem("ky_scroll_prelude") !== "1";
  });
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!show) return;
    const leave = window.setTimeout(() => setLeaving(true), 1500);
    const done = window.setTimeout(() => {
      sessionStorage.setItem("ky_scroll_prelude", "1");
      setShow(false);
    }, 2350);
    return () => { window.clearTimeout(leave); window.clearTimeout(done); };
  }, [show]);

  if (!show) return null;
  const dismiss = () => {
    sessionStorage.setItem("ky_scroll_prelude", "1");
    setLeaving(true);
    window.setTimeout(() => setShow(false), 500);
  };

  return createPortal(
    <div className={`scroll-prelude ${leaving ? "is-leaving" : ""}`} role="presentation">
      <div className="prelude-ink" aria-hidden="true" />
      <div className="prelude-center">
        <div className="prelude-kicker">一部可操作的学习长卷</div>
        <div className="prelude-title" aria-label="纸上功夫">
          {"纸上功夫".split("").map((char, i) => <span key={char} style={{ "--i": i } as React.CSSProperties}>{char}</span>)}
        </div>
        <div className="prelude-rule"><i /></div>
        <div className="prelude-sub">以墨读文 · 以金见道</div>
      </div>
      <button className="prelude-skip" onClick={dismiss}>跳过序章</button>
    </div>,
    document.body,
  );
}
