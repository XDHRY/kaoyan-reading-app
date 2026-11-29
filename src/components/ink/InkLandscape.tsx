import { useEffect, useRef } from "react";

/**
 * 活山水 · 代码水墨长卷
 * 手法参考 MIT 项目 shanshui 的画理：三段景深、近焦远淡、山脚化入纸雾、朱砂点到即止。
 * 这里是为「纸上功夫」重写的轻量 Canvas2D 版本：静态笔墨一次烘焙，雾/鸟/水纹缓慢呼吸。
 * 无图片请求、无 WebGL 依赖；尊重 prefers-reduced-motion，后台标签页自动停笔。
 */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function noise1(seed: number) {
  const r = rng(seed);
  const table = Array.from({ length: 256 }, () => r() * 2 - 1);
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    const a = table[i & 255];
    const b = table[(i + 1) & 255];
    return a + (b - a) * u;
  };
}

function fbm(n: (x: number) => number, x: number, oct = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < oct; i++) {
    v += n(x * freq) * amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return v;
}

const INK = "24, 23, 21";
const PAPER = "246, 242, 232";
const VERMILION = "177, 58, 42";

type Range = {
  seed: number;
  base: number;
  height: number;
  alpha: number;
  freq: number;
  detail: number;
};

/** 一层远山：枯笔山脊 + 向下化开的墨色 */
function paintRange(ctx: CanvasRenderingContext2D, w: number, h: number, cfg: Range) {
  const n = noise1(cfg.seed);
  const r = rng(cfg.seed + 91);
  const ridge: Array<[number, number]> = [];
  const step = Math.max(3, w / 420);
  for (let x = -step * 2; x <= w + step * 2; x += step) {
    const t = x / w;
    const broad = fbm(n, t * cfg.freq, 4);
    const teeth = fbm(n, t * cfg.freq * 5.7 + 40, 3) * cfg.detail;
    const y = cfg.base - (broad * 0.72 + 0.5) * cfg.height - teeth * cfg.height * 0.16;
    ridge.push([x, y]);
  }
  const bottom = Math.min(h * 1.05, cfg.base + cfg.height * 0.75);
  const grad = ctx.createLinearGradient(0, cfg.base - cfg.height, 0, bottom);
  grad.addColorStop(0, `rgba(${INK},${cfg.alpha})`);
  grad.addColorStop(0.42, `rgba(${INK},${cfg.alpha * 0.82})`);
  grad.addColorStop(1, `rgba(${INK},0)`);
  ctx.beginPath();
  ctx.moveTo(ridge[0][0], bottom);
  for (const [x, y] of ridge) ctx.lineTo(x, y);
  ctx.lineTo(ridge[ridge.length - 1][0], bottom);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // 山脊干笔：断续、深浅不一，拒绝光滑矢量边
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 1; i < ridge.length - 1; i++) {
    if (r() < 0.42) continue;
    const [x0, y0] = ridge[i - 1];
    const [x1, y1] = ridge[i];
    ctx.beginPath();
    ctx.moveTo(x0, y0 + r() * 1.5);
    ctx.lineTo(x1, y1 + r() * 1.5);
    ctx.strokeStyle = `rgba(${INK},${cfg.alpha * (0.35 + r() * 0.5)})`;
    ctx.lineWidth = 0.6 + r() * cfg.detail * 1.7;
    ctx.stroke();
  }
  // 山顶苔点，越远越稀
  const dots = Math.floor(w / 26 * cfg.detail);
  for (let i = 0; i < dots; i++) {
    const idx = 1 + Math.floor(r() * (ridge.length - 2));
    const [x, y] = ridge[idx];
    ctx.beginPath();
    ctx.ellipse(x + (r() - 0.5) * 8, y + 2 + r() * 9, 0.7 + r() * 2.2, 0.8 + r() * 3.4, r(), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${INK},${cfg.alpha * (0.12 + r() * 0.28)})`;
    ctx.fill();
  }
  ctx.restore();
}

/** 近景左侧悬崖：全卷唯一的焦墨重色 */
function paintCliff(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const n = noise1(712);
  const r = rng(9917);
  const top = h * 0.46;
  const right = w * 0.24;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-20, h + 20);
  ctx.lineTo(-20, top + 40);
  for (let x = -20; x <= right; x += 6) {
    const y = top + fbm(n, x / w * 5, 4) * h * 0.1 + (x / right) * h * 0.06;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(right * 0.92, h + 20);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, top, 0, h);
  g.addColorStop(0, `rgba(${INK},0.88)`);
  g.addColorStop(0.5, `rgba(${INK},0.72)`);
  g.addColorStop(1, `rgba(${INK},0.06)`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();
  // 斧劈皴：竖向短促裂笔
  for (let i = 0; i < 150; i++) {
    const x = r() * right;
    const y = top + r() * (h - top);
    const len = 12 + r() * 66;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (r() - 0.5) * 10, y + len);
    ctx.strokeStyle = `rgba(${PAPER},${0.025 + r() * 0.08})`;
    ctx.lineWidth = 0.8 + r() * 2.6;
    ctx.stroke();
  }
  ctx.restore();
}

/** 悬崖上的孤松：横枝、层叠针叶团 */
function paintPine(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const r = rng(4411);
  const x0 = w * 0.055;
  const y0 = h * 0.49;
  ctx.save();
  ctx.strokeStyle = `rgba(${INK},0.92)`;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(2, w / 500);
  ctx.beginPath();
  ctx.moveTo(x0 - 20, y0 + 70);
  ctx.bezierCurveTo(x0 + 8, y0 + 12, x0 - 12, y0 - 30, x0 + w * 0.05, y0 - h * 0.12);
  ctx.stroke();
  const pads: Array<[number, number, number]> = [
    [x0 + w * 0.045, y0 - h * 0.12, w * 0.045],
    [x0 + w * 0.015, y0 - h * 0.065, w * 0.055],
    [x0 + w * 0.085, y0 - h * 0.045, w * 0.06],
    [x0 + w * 0.125, y0 - h * 0.02, w * 0.042],
  ];
  for (const [cx, cy, rad] of pads) {
    ctx.beginPath();
    ctx.moveTo(x0 + 4, y0 + 10);
    ctx.quadraticCurveTo(cx - rad * 0.4, cy + rad * 0.6, cx, cy);
    ctx.lineWidth = Math.max(1.2, w / 800);
    ctx.strokeStyle = `rgba(${INK},0.85)`;
    ctx.stroke();
    for (let i = 0; i < 170; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * rad;
      const x = cx + Math.cos(a) * d * 1.35;
      const y = cy + Math.sin(a) * d * 0.42;
      const edge = d / rad;
      ctx.beginPath();
      ctx.ellipse(x, y, 1 + r() * 3.4, 0.7 + r() * 1.8, a, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${INK},${(0.5 - edge * 0.3) * (0.55 + r() * 0.45)})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

function paintWater(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const r = rng(818);
  ctx.save();
  for (let i = 0; i < 70; i++) {
    const y = h * (0.76 + r() * 0.22);
    const x = w * (0.25 + r() * 0.7);
    const len = 12 + r() * w * 0.09;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (r() - 0.5) * 1.5);
    ctx.strokeStyle = `rgba(${INK},${0.025 + r() * 0.06})`;
    ctx.lineWidth = 0.6 + r();
    ctx.stroke();
  }
  ctx.restore();
}

function paintStatic(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  // 朱砂落日，唯一的暖色
  const sunX = w * 0.76;
  const sunY = h * 0.25;
  const sunR = Math.min(w, h) * 0.052;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${VERMILION},0.68)`;
  ctx.fill();

  paintRange(ctx, w, h, { seed: 12, base: h * 0.47, height: h * 0.26, alpha: 0.12, freq: 3.2, detail: 0.35 });
  paintRange(ctx, w, h, { seed: 78, base: h * 0.58, height: h * 0.3, alpha: 0.2, freq: 4.1, detail: 0.55 });
  paintRange(ctx, w, h, { seed: 133, base: h * 0.68, height: h * 0.28, alpha: 0.32, freq: 5.4, detail: 0.8 });
  paintWater(ctx, w, h);
  paintRange(ctx, w, h, { seed: 311, base: h * 0.82, height: h * 0.18, alpha: 0.42, freq: 7, detail: 1 });
  paintCliff(ctx, w, h);
  paintPine(ctx, w, h);
}

function mistBand(ctx: CanvasRenderingContext2D, h: number, y: number, x: number, width: number, alpha: number) {
  const g = ctx.createLinearGradient(x, 0, x + width, 0);
  g.addColorStop(0, `rgba(${PAPER},0)`);
  g.addColorStop(0.25, `rgba(${PAPER},${alpha})`);
  g.addColorStop(0.6, `rgba(${PAPER},${alpha * 0.9})`);
  g.addColorStop(1, `rgba(${PAPER},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, width, h * 0.085);
}

export function InkLandscape({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const still = document.createElement("canvas");
    const stillCtx = still.getContext("2d");
    if (!stillCtx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    const start = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = Math.max(320, Math.round(rect.width));
      h = Math.max(300, Math.round(rect.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      still.width = w;
      still.height = h;
      paintStatic(stillCtx, w, h);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(still, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 1000 / 30 || document.hidden) return;
      last = now;
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(still, 0, 0);
      // 雾：以纸为色，缓慢横移，分开三段景深
      mistBand(ctx, h, h * 0.43, ((t * 7) % (w * 1.6)) - w * 0.5, w * 0.85, 0.34);
      mistBand(ctx, h, h * 0.58, w - ((t * 4.5) % (w * 1.7)), w * 0.95, 0.28);
      mistBand(ctx, h, h * 0.73, ((t * 3) % (w * 1.5)) - w * 0.35, w * 0.7, 0.22);
      // 三只远鸟，滑翔很慢
      for (let i = 0; i < 3; i++) {
        const bx = w * 0.52 + ((t * (9 + i * 1.7) + i * 130) % (w * 0.52));
        const by = h * (0.2 + i * 0.035) + Math.sin(t * 0.5 + i) * 5;
        const flap = Math.sin(t * 2.2 + i * 1.8) * 3.2;
        const s = 5.5 - i * 0.8;
        ctx.beginPath();
        ctx.moveTo(bx - s, by + flap);
        ctx.quadraticCurveTo(bx - s * 0.35, by - s * 0.45, bx, by);
        ctx.quadraticCurveTo(bx + s * 0.35, by - s * 0.45, bx + s, by + flap);
        ctx.strokeStyle = `rgba(${INK},${0.5 - i * 0.08})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    };
    if (!reduced) raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
