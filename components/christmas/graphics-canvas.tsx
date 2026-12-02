"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import type { AssetManifest } from "@/lib/christmas/asset-manifest";
import type { Graphics } from "@/lib/christmas/preferences";
import { disposeTree, loadTree, type TreeAssets } from "./asset-loader";
import { createGraphics, type GraphicsFailure, type PerformanceSample } from "./graphics-engine";

type Props = {
  manifest: AssetManifest;
  graphics: Graphics;
  wide: boolean;
  dark: boolean;
  motion: boolean;
  automatic: boolean;
  monitor: boolean;
  preset: string;
  still: string;
  loop: string;
  Poster: ComponentType<{ still: string; loop?: string }>;
};

export default function GraphicsCanvas({ manifest, graphics, wide, dark, motion, automatic, monitor, preset, still, loop, Poster }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createGraphics> | null>(null);
  const [failure, setFailure] = useState<GraphicsFailure | "asset" | "software" | "slow" | null>(null);
  const [ready, setReady] = useState(false);
  const [sample, setSample] = useState<PerformanceSample | null>(null);
  const [attempt, setAttempt] = useState(0);
  const monitored = useRef(monitor);
  const initial = useRef({ manifest, graphics, wide, dark, motion, automatic });
  useEffect(() => {
    monitored.current = monitor;
    engine.current?.setMonitor(monitor ? setSample : undefined);
  }, [monitor]);

  useEffect(() => {
    const { manifest, graphics, wide, dark, motion, automatic } = initial.current;
    const controller = new AbortController();
    const { signal } = controller;
    const element = canvas.current;
    let context: WebGL2RenderingContext | null = null;
    let retry: number | undefined;

    function unavailable(reason: GraphicsFailure | "asset" | "software" | "slow") {
      if (signal.aborted) return;
      if (engine.current) {
        const previous = engine.current;
        engine.current = null;
        // Shader errors can be emitted inside renderer.render().
        queueMicrotask(() => previous.dispose());
      } else {
        context?.getExtension("WEBGL_lose_context")?.loseContext();
      }
      setFailure(reason);
      setReady(false);
      if (reason === "context" && attempt === 0) retry = window.setTimeout(() => {
        setFailure(null);
        setAttempt(1);
      }, 1800);
    }

    async function run() {
      if (!element || signal.aborted) return;
      try {
        context = element.getContext("webgl2", { alpha: true, antialias: graphics.detail > 2 });
        if (!context) return unavailable("webgl2");
        const debug = context.getExtension("WEBGL_debug_renderer_info");
        const renderer = debug && String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL));
        if (automatic && renderer && /swiftshader|llvmpipe|software rasterizer/i.test(renderer)) return unavailable("software");
      } catch {
        return unavailable("renderer");
      }
      let tree: TreeAssets | undefined;
      try {
        const level = ["medium", "medium", "medium", "high", "ultra", "extreme"][Math.round(graphics.detail)];
        tree = wide ? await loadTree(manifest, level, graphics.detail, signal) : undefined;
        signal.throwIfAborted();
      } catch {
        if (tree) disposeTree(tree);
        return unavailable("asset");
      }

      try {
        engine.current = createGraphics(element, {
          context, tree, graphics, dark, motion, automatic,
          onReady: () => setReady(true),
          onUnavailable: unavailable,
          onSlow: () => unavailable("slow"),
        });
        engine.current.setMonitor(monitored.current ? setSample : undefined);
      } catch {
        if (tree) disposeTree(tree);
        unavailable("renderer");
      }
    }
    const frame = requestAnimationFrame(() => void run());
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      if (retry) clearTimeout(retry);
      if (engine.current) engine.current.dispose();
      else if (context && !context.isContextLost()) context.getExtension("WEBGL_lose_context")?.loseContext();
      engine.current = null;
    };
  }, [attempt]);

  const lite = motion && (failure === "software" || failure === "slow");
  return (
    <div data-christmas-mode={failure ? (lite ? "lite" : "fallback") : ready ? "webgl2" : "loading"} data-graphics-failure={failure ?? undefined}
      className={lite ? "christmas-flurries" : undefined}>
      {!ready && wide && <Poster still={still} loop={lite ? loop : undefined} />}
      {!failure && <canvas key={attempt} ref={canvas} />}
      {monitor && ready && sample && (
        <output className="christmas-meter" data-performance={JSON.stringify({ ...sample, preset })}>
          {`${preset} · ${sample.fps.toFixed(1)} FPS · p95 ${sample.p95.toFixed(1)} ms\n${sample.calls} draw calls · ${sample.triangles} triângulos\n${sample.width} × ${sample.height} · DPR ${sample.dpr.toFixed(2)}\n${sample.renderer}`}
        </output>
      )}
    </div>
  );
}
