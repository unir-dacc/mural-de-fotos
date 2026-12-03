"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { assetUrl } from "@/lib/christmas/asset-manifest";
import { createGlobeSnow } from "@/lib/christmas/globe-physics";
import { levels } from "@/lib/christmas/preferences";
import { useSeason } from "../seasonal-provider";
import { snowGlobeEvent, type GlobeOrigin } from "./globe-events";
import type { createGlobeRenderer } from "./globe-webgl";
import "./snow-globe.css";

type Burst = GlobeOrigin & { id: number };
const duration = 2050;
const reducedDuration = 620;

export function SnowGlobeLike() {
  const pathname = usePathname();
  const { active, motion, manifest, quality } = useSeason();
  const [burst, setBurst] = useState<Burst | null>(null);
  const nextId = useRef(0);
  const useCanvas = useRef(false);
  const preferCanvas = useCallback(() => { useCanvas.current = true; }, []);
  const removal = useRef<number | undefined>(undefined);
  const finish = useCallback((id: number) => {
    if (id !== nextId.current) return;
    window.clearTimeout(removal.current);
    removal.current = window.setTimeout(() => {
      setBurst((current) => current?.id === id ? null : current);
    }, 900);
  }, []);
  useEffect(() => {
    if (!active || !motion || useCanvas.current || levels[quality].detail < 2 ||
      matchMedia("(pointer: coarse) and (max-width: 767px)").matches) return;
    const idle = window.requestIdleCallback?.(() => {
      if ("WebGL2RenderingContext" in window) void import("./globe-webgl").catch(() => {});
    });
    return () => { if (idle !== undefined) window.cancelIdleCallback(idle); };
  }, [active, motion, quality]);
  useEffect(() => {
    if (!active) return;
    function launch(event: Event) {
      const origin = (event as CustomEvent<GlobeOrigin>).detail;
      if (!document.hidden) setBurst({ ...origin, id: ++nextId.current });
      window.clearTimeout(removal.current);
    }
    function pause() {
      if (document.hidden) setBurst(null);
    }
    window.addEventListener(snowGlobeEvent, launch);
    document.addEventListener("visibilitychange", pause);
    return () => {
      window.clearTimeout(removal.current);
      window.removeEventListener(snowGlobeEvent, launch);
      document.removeEventListener("visibilitychange", pause);
      setBurst(null);
    };
  }, [active, motion, pathname]);

  if (!active || !burst) return null;
  const detail = useCanvas.current ? 1 : levels[quality].detail;
  return createPortal(
    <Globe key={`${motion}-${detail}`} onFinish={finish} onSlowGraphics={preferCanvas} burst={burst} motion={motion} detail={detail}
      poster={assetUrl(manifest, "tree.webp")} hdr={assetUrl(manifest, "studio.hdr")} />,
    document.body,
  );
}

function Globe({ burst, motion, detail, poster, hdr, onFinish, onSlowGraphics }: {
  burst: Burst; motion: boolean; detail: number; poster: string; hdr: string;
  onFinish: (id: number) => void;
  onSlowGraphics: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLCanvasElement>(null);
  const accelerated = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof createGlobeRenderer> | null>(null);
  const rendered = useRef(false);
  const [mode, setMode] = useState<"2d" | "3d">("2d");

  useEffect(() => {
    if (!motion || detail < 2 || matchMedia("(pointer: coarse) and (max-width: 767px)").matches) return;
    const canvas = accelerated.current;
    if (!canvas) return;
    let disposed = false;
    let frame = 0;
    const failed = () => {
      queueMicrotask(() => {
        if (disposed) return;
        renderer.current?.dispose();
        renderer.current = null;
        rendered.current = false;
        setMode("2d");
      });
    };
    let context: WebGL2RenderingContext | null = null;
    // Defer allocation so Strict Mode's rehearsal can finish without losing the canvas.
    frame = requestAnimationFrame(() => {
      try {
        context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
      } catch {
        return;
      }
      const gl = context;
      if (!gl) return;
      void import("./globe-webgl").then(({ createGlobeRenderer }) => {
        if (disposed) return;
        try {
          renderer.current = createGlobeRenderer(canvas, gl, detail, hdr, failed);
        } catch {
          gl.getExtension("WEBGL_lose_context")?.loseContext();
          failed();
        }
      }).catch(failed);
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      renderer.current?.dispose();
      renderer.current = null;
      if (context && !context.isContextLost()) context.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [detail, hdr, motion]);

  useEffect(() => {
    const element = layer.current;
    const canvas = fallback.current;
    if (!element) return;
    const ctx = motion ? canvas?.getContext("2d") : null;
    const snow = ctx ? createGlobeSnow(72) : null;
    const total = motion ? duration : reducedDuration;
    let frame = 0;
    let previous = 0;
    let played = 0;
    let slowFrames = 0;
    let size = 0;

    function place() {
      if (!element) return;
      const viewport = window.visualViewport;
      const width = viewport?.width ?? innerWidth, height = viewport?.height ?? innerHeight;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      size = Math.floor(Math.min(256, width * .46, width - 28, height - 28));
      size = Math.max(1, size);
      const half = size / 2 + 14;
      const centerX = Math.min(Math.max(burst.x, left + half), left + width - half);
      const centerY = Math.min(Math.max(burst.y - size * .38, top + half), top + height - half);
      Object.assign(element.style, {
        width: `${size}px`, height: `${size}px`,
        left: `${centerX - size / 2}px`, top: `${centerY - size / 2}px`,
      });
      if (canvas && ctx) {
        canvas.width = canvas.height = Math.floor(size * Math.min(devicePixelRatio || 1, 1.5));
      }
    }

    function draw(now: number) {
      // A shader compilation or a stalled frame should not skip the entire reveal.
      const frameMs = previous ? Math.max(0, now - previous) : 0;
      const deltaMs = Math.min(65, frameMs);
      previous = now;
      played = Math.min(total, played + deltaMs);
      animation.currentTime = played;
      if (played >= total) {
        onFinish(burst.id);
        return;
      }
      const elapsed = played / 1000;
      const delta = deltaMs / 1000;
      if (renderer.current) {
        try {
          renderer.current.draw(elapsed, delta, size);
          // Ignore initial shader compilation and isolated hitches. Keep this
          // burst intact and use Canvas 2D for future bursts in this visit.
          if (rendered.current && elapsed > .25) {
            slowFrames = frameMs >= 100 ? slowFrames + 1 : 0;
            if (slowFrames === 5) onSlowGraphics();
          }
          if (!rendered.current) {
            rendered.current = true;
            setMode("3d");
          }
        } catch {
          renderer.current.dispose();
          renderer.current = null;
          setMode("2d");
        }
      }
      if (!renderer.current && ctx && canvas && snow) {
        snow.step(delta, elapsed);
        drawFallback(ctx, canvas.width, snow, elapsed);
      }
      frame = requestAnimationFrame(draw);
    }

    renderer.current?.reset();
    place();
    const animation = element.animate(motion ? [
      { opacity: 0, transform: "translateY(15px) scale(.48)", offset: 0, easing: "cubic-bezier(.16,.8,.24,1)" },
      { opacity: 1, transform: "translateY(-4px) scale(1.07)", offset: .17, easing: "ease-out" },
      { opacity: 1, transform: "translateY(0) scale(.98)", offset: .25 },
      { opacity: 1, transform: "translateY(0) scale(1)", offset: .33 },
      { opacity: 1, transform: "scale(1)", offset: .72, easing: "ease-in" },
      { opacity: 0, transform: "translateY(-9px) scale(1.04)", offset: 1 },
    ] : [{ opacity: 1 }, { opacity: 1, offset: .7 }, { opacity: 0 }], { duration: total, fill: "both" });
    if (motion) {
      animation.pause();
      frame = requestAnimationFrame(draw);
    } else {
      animation.onfinish = () => onFinish(burst.id);
    }
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      animation.cancel();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  }, [burst, motion, onFinish, onSlowGraphics]);

  return (
    <div ref={layer} className="snow-globe-like" aria-hidden="true" data-snow-globe={motion ? mode : "still"}>
      {mode === "2d" && <div className="snow-globe-illustration">
        <div className="snow-globe-glass">
          {/* The small offline Cycles render already ships with the seasonal release. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster} alt="" draggable={false} />
          <div className="snow-globe-ground" />
          <div key={burst.id} className="snow-globe-heart" />
        </div>
        <div className="snow-globe-base" />
      </div>}
      {motion && <>
        <canvas ref={fallback} className="snow-globe-particles" hidden={mode === "3d"} />
        <canvas ref={accelerated} className="snow-globe-particles" hidden={mode !== "3d"} />
      </>}
    </div>
  );
}

function drawFallback(ctx: CanvasRenderingContext2D, size: number,
  snow: ReturnType<typeof createGlobeSnow>, elapsed: number) {
  ctx.clearRect(0, 0, size, size);
  const scale = size * .395;
  const { positions, size: flakes } = snow;
  for (let i = 0; i < flakes.length; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const depth = (z + 1) * .5;
    ctx.globalAlpha = .28 + depth * .65;
    ctx.fillStyle = "#f4fcff";
    ctx.beginPath();
    ctx.arc(size * .5 + x * scale, size * .467 - y * scale, size * .0038 * flakes[i] * (.55 + depth), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ffd180";
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.39996 + elapsed * .55;
    const distance = size * (.17 + elapsed * (.045 + i % 4 * .02));
    ctx.globalAlpha = Math.sin(Math.min(1, elapsed / 2.05) * Math.PI) * (.28 + i % 3 * .22);
    ctx.beginPath();
    ctx.arc(size * .5 + Math.cos(angle) * distance, size * .46 + Math.sin(angle) * distance, size * .004, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
