"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/christmas/asset-manifest";
import { createQualityController, frameMetrics, qualityCeiling, tuning } from "@/lib/christmas/adaptive-quality";
import { levels, type Preset } from "@/lib/christmas/preferences";
import type { PerformanceSample } from "./graphics-engine";
import { useSeason } from "./seasonal-provider";

const GraphicsCanvas = dynamic(() => import("./graphics-canvas"), { ssr: false });
const DebugPanel = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_CHRISTMAS_DEBUG === "true"
  ? dynamic(() => import("./graphics-debug"), { ssr: false }) : null;

function HybridDecoration() {
  const { motion, manifest, quality, setQuality } = useSeason();
  const { resolvedTheme } = useTheme();
  const [ceiling, setCeiling] = useState(1);
  const [debug, setDebug] = useState({ preset: "Auto" as Preset, wind: undefined as number | undefined,
    particles: undefined as number | undefined, animate: true, shaders: false });
  const [sample, setSample] = useState<PerformanceSample | null>(null);
  const [settledLoop, setSettledLoop] = useState<string>();
  const controller = useRef(createQualityController(1));
  useEffect(() => {
    const synchronize = () => setCeiling(qualityCeiling(innerWidth, innerHeight, devicePixelRatio));
    const frame = requestAnimationFrame(synchronize);
    window.addEventListener("resize", synchronize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", synchronize);
    };
  }, []);

  const automatic = !DebugPanel || debug.preset === "Auto";
  const moving = motion && (!DebugPanel || debug.animate);
  useEffect(() => {
    controller.current = createQualityController(ceiling);
    setQuality(moving ? "Lite" : "Fallback");
  }, [ceiling, moving, automatic, setQuality]);

  let effective = automatic ? quality : debug.preset;
  if (effective === "Auto") effective = quality;
  if (!moving && automatic) effective = "Fallback";
  const wide = ceiling > 1;
  if (!wide && effective !== "Fallback") effective = moving ? "Lite" : "Fallback";
  const animated = effective === "Lite" && moving;
  const loop = wide && animated ? assetUrl(manifest, "tree-loop.webp") : undefined;

  useEffect(() => {
    if (!automatic || !animated || (loop && loop !== settledLoop)) return;
    let previous = 0;
    let elapsed = 0;
    let warmup = 0;
    let frame = 0;
    const intervals: number[] = [];
    function tick(now: number) {
      if (previous) {
        const interval = now - previous;
        warmup += interval;
        if (warmup >= tuning.warmupMs) {
          intervals.push(interval);
          elapsed += interval;
          if (elapsed >= tuning.sampleMs) {
            const next = controller.current.observe(frameMetrics(intervals), now);
            intervals.length = 0;
            elapsed = 0;
            if (next) {
              setQuality(next);
              return;
            }
          }
        }
      }
      previous = now;
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      previous = elapsed = warmup = 0;
      intervals.length = 0;
      if (!document.hidden) frame = requestAnimationFrame(tick);
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [automatic, animated, loop, settledLoop, setQuality]);

  const graphics = { ...levels[effective] };
  if (DebugPanel) {
    graphics.wind = debug.wind ?? graphics.wind;
    graphics.particles = debug.particles ?? graphics.particles;
  }
  const still = assetUrl(manifest, "tree.webp");
  const webgl = effective !== "Lite" && effective !== "Fallback";
  const key = JSON.stringify([effective, moving, resolvedTheme, graphics, manifest.assets, debug.shaders]);
  return (
    <>
      <div className="christmas-ambient" aria-hidden="true" data-christmas-preset={effective}>
        {wide && <TreePoster still={still} loop={loop} onLoopSettled={setSettledLoop} />}
        {webgl ? (
          <GraphicsCanvas key={key} manifest={manifest} graphics={graphics}
            dark={resolvedTheme === "dark"} motion={moving} debugShaders={!!DebugPanel && debug.shaders}
            onSample={(next) => {
              if (DebugPanel) setSample(next);
              if (!automatic) return;
              const preset = controller.current.observe(next, performance.now());
              if (preset) setQuality(preset);
            }}
            onFailure={() => {
              setQuality(controller.current.unavailable(performance.now()));
              if (DebugPanel) setDebug((current) => ({ ...current, preset: "Auto" }));
            }} />
        ) : (
          <div data-christmas-mode={effective.toLowerCase()} className={animated ? "christmas-flurries" : undefined} />
        )}
      </div>
      {DebugPanel && <DebugPanel settings={debug} onChange={(patch) => {
        setSample(null);
        setDebug((current) => ({ ...current, ...patch }));
      }} preset={effective} sample={webgl ? sample : null} graphics={graphics} />}
    </>
  );
}

function TreePoster({ still, loop, onLoopSettled }: { still: string; loop?: string; onLoopSettled: (url: string) => void }) {
  const [loadedLoop, setLoadedLoop] = useState<string>();
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="christmas-tree-poster" src={still} alt=""
        style={{ visibility: loop && loadedLoop === loop ? "hidden" : undefined }} />
      {loop && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="christmas-tree-poster christmas-tree-loop" src={loop} alt=""
          onLoad={() => { setLoadedLoop(loop); onLoopSettled(loop); }}
          onError={() => onLoopSettled(loop)} style={{ opacity: loadedLoop === loop ? 1 : 0 }} />
      )}
    </>
  );
}

export function SeasonalExperience() {
  const { active } = useSeason();
  const pathname = usePathname();
  return active && pathname === "/" ? <HybridDecoration /> : null;
}
