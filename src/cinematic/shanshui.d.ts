declare module "@/cinematic/shanshui/engine/engine.js" {
  export const W: number;
  export const H: number;
  export class Engine {
    constructor(canvas: HTMLCanvasElement, options?: { scale?: number });
    targets: { sceneA: unknown };
    buildScene(module: unknown, options?: Record<string, unknown>): Promise<unknown>;
    disposeScene(scene: unknown): void;
    renderScene(scene: unknown, time: number, target: unknown, camAdd?: Record<string, number>): void;
    gradeAt(scene: unknown, time: number): unknown;
    present(srcTarget: unknown, grade: unknown): void;
  }
}
declare module "@/cinematic/shanshui/scenes/s02-golden-river.js" {
  const scene: unknown;
  export default scene;
}
