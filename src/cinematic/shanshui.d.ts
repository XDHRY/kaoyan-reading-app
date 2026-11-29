declare module "@/cinematic/shanshui/engine/engine.js" {
  export const W: number;
  export const H: number;
  export class Engine {
    constructor(canvas: HTMLCanvasElement, options?: { scale?: number });
    buildScene(module: unknown, options?: Record<string, unknown>): Promise<unknown>;
    disposeScene(scene: unknown): void;
  }
}
declare module "@/cinematic/shanshui/scenes/s02-golden-river.js" {
  const scene: unknown;
  export default scene;
}
