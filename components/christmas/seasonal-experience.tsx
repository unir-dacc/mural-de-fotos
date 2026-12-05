"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/christmas/asset-manifest";
import { createCriticalPerformanceCheck } from "@/lib/christmas/adaptive-quality";
import { levels, type Preset } from "@/lib/christmas/preferences";
import type { PerformanceSample } from "./graphics-engine";
import { useSeason } from "./seasonal-provider";

const SnowLite = dynamic(() => import("./snow-lite"), { ssr: false });
const GraphicsCanvas = dynamic(() => import("./graphics-canvas"), { ssr: false });
const DebugPanel = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_CHRISTMAS_DEBUG === "true"
  ? dynamic(() => import("./graphics-debug"), { ssr: false }) : null;

function HybridDecoration() {
  const { motion, manifest, quality, setQuality } = useSeason();
  const { resolvedTheme } = useTheme();
  const [wide, setWide] = useState<boolean | null>(null);
  const [debug, setDebug] = useState({ preset: "Auto" as Preset, wind: undefined as number | undefined,
    particles: undefined as number | undefined, animate: true, shaders: false });
  const [sample, setSample] = useState<PerformanceSample | null>(null);
  const critical = useRef(createCriticalPerformanceCheck());
  useEffect(() => {
    const viewport = matchMedia("(min-width: 1680px)");
    const synchronize = () => setWide(viewport.matches);
    const frame = requestAnimationFrame(synchronize);
    viewport.addEventListener("change", synchronize);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("change", synchronize);
    };
  }, []);

  const automatic = !DebugPanel || debug.preset === "Auto";
  const moving = motion && (!DebugPanel || debug.animate);
  let effective = debug.preset === "Auto" || !DebugPanel ? quality : debug.preset;
  if (!moving && automatic) effective = "Fallback";
  if (wide === false && effective !== "Fallback") effective = moving ? "Lite" : "Fallback";
  const animated = effective === "Lite" && moving;
  const loop = wide && animated ? assetUrl(manifest, "tree-loop.webp") : undefined;

  const graphics = { ...levels[effective] };
  if (DebugPanel) {
    graphics.wind = debug.wind ?? graphics.wind;
    graphics.particles = debug.particles ?? graphics.particles;
  }
  const still = assetUrl(manifest, "tree.webp");
  const webgl = wide && effective !== "Lite" && effective !== "Fallback";
  const key = JSON.stringify([effective, moving, resolvedTheme, graphics, manifest.assets, debug.shaders]);
  useEffect(() => { critical.current = createCriticalPerformanceCheck(); }, [key, automatic, wide]);
  if (wide === null) return null;
  return (
    <>
      <div className="christmas-ambient" aria-hidden="true" data-christmas-preset={effective}>
        {wide && <TreePoster still={still} loop={loop} />}
        {webgl ? (
          <GraphicsCanvas key={key} manifest={manifest} graphics={graphics}
            dark={resolvedTheme === "dark"} motion={moving} debugShaders={!!DebugPanel && debug.shaders}
            onSample={(next) => {
              if (DebugPanel) setSample(next);
              if (automatic && critical.current(next)) setQuality("Lite");
            }}
            onFailure={() => {
              setQuality("Lite");
              if (DebugPanel) setDebug((current) => ({ ...current, preset: "Auto" }));
            }} />
        ) : (
          <div data-christmas-mode={effective.toLowerCase()}>
            {animated && <SnowLite dark={resolvedTheme === "dark"} />}
          </div>
        )}
      </div>
      {DebugPanel && <DebugPanel settings={debug} onChange={(patch) => {
        setSample(null);
        setDebug((current) => ({ ...current, ...patch }));
      }} preset={effective} sample={webgl ? sample : null} graphics={graphics} />}
    </>
  );
}

function TreePoster({ still, loop }: { still: string; loop?: string }) {
  const [loadedLoop, setLoadedLoop] = useState<string>();
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="christmas-tree-poster" src={still} alt=""
        style={{ visibility: loop && loadedLoop === loop ? "hidden" : undefined }} />
      {loop && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="christmas-tree-poster christmas-tree-loop" src={loop} alt=""
          onLoad={() => setLoadedLoop(loop)} style={{ opacity: loadedLoop === loop ? 1 : 0 }} />
      )}
    </>
  );
}

export function SeasonalExperience() {
  const { active } = useSeason();
  const pathname = usePathname();
  return active && pathname === "/" ? <HybridDecoration /> : null;
}
