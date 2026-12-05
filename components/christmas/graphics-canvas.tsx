"use client";

import { useEffect, useRef, useState } from "react";
import type { AssetManifest } from "@/lib/christmas/asset-manifest";
import type { Graphics } from "@/lib/christmas/preferences";
import SnowLite from "./snow-lite";
import { disposeTree, loadTree, type TreeAssets } from "./asset-loader";
import { createGraphics, type GraphicsFailure, type PerformanceSample } from "./graphics-engine";

type Failure = GraphicsFailure | "asset";
type Props = {
  manifest: AssetManifest;
  graphics: Graphics;
  dark: boolean;
  motion: boolean;
  debugShaders: boolean;
  onSample: (sample: PerformanceSample) => void;
  onFailure: () => void;
};

export default function GraphicsCanvas(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const initial = useRef(props);
  const callbacks = useRef({ sample: props.onSample, failure: props.onFailure });
  useEffect(() => {
    callbacks.current = { sample: props.onSample, failure: props.onFailure };
  }, [props.onSample, props.onFailure]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const { manifest, graphics, dark, motion, debugShaders } = initial.current;
    const element = canvas.current;
    const controller = new AbortController();
    const { signal } = controller;
    let context: WebGL2RenderingContext | null = null;
    let engine: ReturnType<typeof createGraphics> | undefined;
    let retry: number | undefined;
    let failed = false;
    let load: AbortController | undefined;
    if (!element) return;

    function unavailable(reason: Failure) {
      if (signal.aborted || failed) return;
      failed = true;
      load?.abort();
      const previous = engine;
      engine = undefined;
      if (previous) queueMicrotask(() => previous.dispose());
      else if (context && !context.isContextLost()) context.getExtension("WEBGL_lose_context")?.loseContext();
      setFailure(reason);
      setReady(false);
      if (reason === "context" && attempt === 0) {
        retry = window.setTimeout(() => {
          setFailure(null);
          setAttempt(1);
        }, 1800);
      } else {
        callbacks.current.failure();
      }
    }

    // Listen before fetching models so a lost context during startup can also recover.
    const contextLost = (event: Event) => {
      event.preventDefault();
      unavailable("context");
    };
    element.addEventListener("webglcontextlost", contextLost);
    async function run(target: HTMLCanvasElement) {
      try {
        context = target.getContext("webgl2", { alpha: true, antialias: graphics.detail > 2 });
        if (!context) return unavailable("webgl2");
        if (context.getParameter(context.MAX_TEXTURE_SIZE) < 2048) return unavailable("renderer");
      } catch {
        return unavailable("renderer");
      }
      let tree: TreeAssets | undefined;
      try {
        const level = ["medium", "medium", "medium", "high", "ultra", "extreme"][Math.round(graphics.detail)];
        load = new AbortController();
        tree = await loadTree(manifest, level, graphics.detail, load.signal);
        if (signal.aborted || failed) {
          disposeTree(tree);
          return;
        }
      } catch {
        return unavailable("asset");
      }
      try {
        engine = createGraphics(target, {
          context, tree, graphics, dark, motion, debugShaders,
          onReady: () => setReady(true),
          onUnavailable: unavailable,
        });
        engine.setMonitor((sample) => callbacks.current.sample(sample));
      } catch {
        disposeTree(tree);
        unavailable("renderer");
      }
    }
    const frame = requestAnimationFrame(() => void run(element));
    return () => {
      controller.abort();
      load?.abort();
      cancelAnimationFrame(frame);
      if (retry) clearTimeout(retry);
      element.removeEventListener("webglcontextlost", contextLost);
      if (engine) engine.dispose();
      else if (context && !context.isContextLost()) context.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [attempt]);

  return (
    <div data-christmas-mode={ready ? "webgl2" : failure ? "fallback" : "loading"}
      data-graphics-failure={failure ?? undefined}>
      {(failure || !ready) && props.motion && <SnowLite dark={props.dark} />}
      <canvas key={attempt} ref={canvas} className={ready ? "christmas-canvas-ready" : "christmas-canvas-loading"} />
    </div>
  );
}
