import { useEffect, useRef, useState } from "react";
import type { Engine as CinematicEngine } from "@/cinematic/shanshui/engine/engine.js";

type Props = {
  className?: string;
  onReady?: () => void;
};

/**
 * 金色江河：真正的 2.5D 分层山水，而非视频或一张背景图。
 * 静态笔墨在初始化时烘焙；每帧只更新水、雾、松与镜头。
 */
export function CinematicLandscape({ className = "", onReady }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    const canvasElement = canvasRef.current;
    const wrapElement = wrapRef.current;
    if (!canvasElement || !wrapElement) return;
    const canvas: HTMLCanvasElement = canvasElement;
    const wrap: HTMLDivElement = wrapElement;

    let disposed = false;
    let engine: CinematicEngine | undefined;
    let scene: unknown;
    let raf = 0;
    let last = 0;
    let visible = true;
    let inView = true;
    let start = performance.now();
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let scroll = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;

    const measure = () => {
      const section = wrap.closest(".cinema-scroll");
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const travel = Math.max(1, rect.height - window.innerHeight);
      scroll = Math.max(0, Math.min(1, -rect.top / travel));
    };
    const onPointer = (event: PointerEvent) => {
      if (coarse || reduced) return;
      pointer.tx = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    const onVisibility = () => {
      visible = !document.hidden;
      if (visible) {
        start = performance.now() - last;
        raf = requestAnimationFrame(frame);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView && visible && !disposed) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(frame);
      }
    }, { threshold: 0.01 });

    const frame = (now: number) => {
      if (disposed || !engine || !scene) return;
      if (!visible || !inView) return;
      const interval = coarse ? 50 : 1000 / 30;
      if (now - last < interval) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const elapsed = reduced ? 0 : (now - start) / 1000;
      last = now;
      pointer.x += (pointer.tx - pointer.x) * 0.035;
      pointer.y += (pointer.ty - pointer.y) * 0.035;
      try {
        engine.renderScene(scene, 3 + elapsed * 0.42, engine.targets.sceneA, {
          x: pointer.x * 30 + scroll * 105,
          y: pointer.y * 12 + scroll * 28,
          dolly: scroll * 0.11,
          zoom: 1 + scroll * 0.075,
          roll: pointer.x * 0.0015,
        });
        engine.present(engine.targets.sceneA, engine.gradeAt(scene, 3 + elapsed * 0.42));
      } catch {
        setFailed(true);
        return;
      }
      if (!reduced) raf = requestAnimationFrame(frame);
    };

    async function boot() {
      try {
        // 移动端纵深交给竖版真迹长卷：不启动 WebGL 引擎，省 GPU 与电量，首屏即达。
        if (window.matchMedia("(max-width: 767px)").matches) {
          setFailed(true);
          readyRef.current?.();
          return;
        }
        // 软件光栅化会让三十五层笔墨构图长时间阻塞主线程；这类环境保留高清长卷，
        // 真 GPU 才启动动态镜头。这里只识别明确的软件渲染器，不误伤普通设备。
        const gl = canvas.getContext("webgl2", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          premultipliedAlpha: false,
          preserveDrawingBuffer: true,
          powerPreference: "high-performance",
        });
        if (!gl) throw new Error("WebGL2 unavailable");
        const debug = gl.getExtension("WEBGL_debug_renderer_info");
        const renderer = String(debug
          ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER));
        if (/swiftshader|llvmpipe|softpipe|software/i.test(renderer)) {
          setFailed(true);
          readyRef.current?.();
          return;
        }
        const [{ Engine }, sceneModule] = await Promise.all([
          import("@/cinematic/shanshui/engine/engine.js"),
          import("@/cinematic/shanshui/scenes/s02-golden-river.js"),
        ]);
        if (disposed) return;
        const created = new Engine(canvas, { scale: coarse ? 0.42 : 0.64 });
        engine = created;
        scene = await created.buildScene(sceneModule, {});
        if (disposed) {
          created.disposeScene(scene);
          return;
        }
        measure();
        observer.observe(wrap);
        window.addEventListener("scroll", measure, { passive: true });
        window.addEventListener("pointermove", onPointer, { passive: true });
        document.addEventListener("visibilitychange", onVisibility);
        readyRef.current?.();
        raf = requestAnimationFrame(frame);
      } catch (error) {
        console.warn("山水动态画布已切换为静态长卷", error);
        setFailed(true);
        readyRef.current?.();
      }
    }
    void boot();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      if (engine && scene) engine.disposeScene(scene);
      // 不主动 loseContext：React 开发模式的 effect 重挂载会复用同一 canvas，
      // 主动销毁会让第二次初始化拿到已丢失的 GL 上下文。浏览器会在卸载时回收。
    };
  }, []);

  return (
    <div ref={wrapRef} className={`cinematic-landscape ${failed ? "is-static" : ""} ${className}`} aria-hidden="true">
      <canvas ref={canvasRef} />
      <div className="cinematic-grain" />
      <div className="cinematic-light" />
    </div>
  );
}
