"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { assetUrl, graphicsDirectory, parseManifest, type AssetManifest } from "@/lib/christmas/asset-manifest";
import { useSeason } from "./seasonal-provider";

const GraphicsCanvas = dynamic(() => import("./graphics-canvas"), { ssr: false });

function HybridDecoration() {
  const { graphics, motion, preferences } = useSeason();
  const { resolvedTheme } = useTheme();
  const [header, setHeader] = useState<HTMLElement | null>(null);
  const [manifest, setManifest] = useState<AssetManifest | null>(null);
  const [screen, setScreen] = useState({ wide: false, compact: true });
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${graphicsDirectory}/manifest.json`, { signal: controller.signal, cache: "no-cache" })
      .then((result) => {
        if (!result.ok) throw new Error("Missing Christmas release");
        return result.json();
      })
      .then(parseManifest).then(setManifest).catch(() => {});
    const wide = matchMedia("(min-width: 1680px)");
    const compact = matchMedia("(max-width: 900px), (pointer: coarse)");
    const synchronize = () => setScreen({ wide: wide.matches, compact: compact.matches });
    const frame = requestAnimationFrame(() => {
      setHeader(document.querySelector(".mural-header"));
      synchronize();
    });
    wide.addEventListener("change", synchronize);
    compact.addEventListener("change", synchronize);
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      wide.removeEventListener("change", synchronize);
      compact.removeEventListener("change", synchronize);
    };
  }, []);

  if (!manifest) return null;
  const preset = preferences.preset === "Auto" ? (!motion ? "Fallback" : screen.compact ? "Lite" : "Medium") : preferences.preset;

  const effective = !screen.wide && preset !== "Fallback" ? (motion ? "Lite" : "Fallback") : preset;
  const garland = assetUrl(manifest, "garland.webp");
  const still = assetUrl(manifest, "tree.webp");
  const loop = assetUrl(manifest, "tree-loop.webp");
  const key = JSON.stringify([effective, motion, resolvedTheme, screen.wide, graphics, manifest.assets]);
  return (
    <div className="christmas-ambient" aria-hidden="true">
      {header && createPortal(
        // The artwork is a local pre-rendered image with transparency.
        // eslint-disable-next-line @next/next/no-img-element
        <img aria-hidden="true" className={`christmas-garland${motion && preset !== "Fallback" ? " christmas-garland-sway" : ""}`} src={garland} alt="" />,
        header,
      )}
      {effective === "Fallback" || effective === "Lite" ? (
        <div data-christmas-mode={effective.toLowerCase()} className={effective === "Lite" && motion ? "christmas-flurries" : undefined}>
          {screen.wide && <TreePoster still={still} loop={effective === "Lite" && motion ? loop : undefined} />}
        </div>
      ) : (
        <GraphicsCanvas key={key} manifest={manifest} graphics={graphics}
          wide={screen.wide} dark={resolvedTheme === "dark"} motion={motion}
          automatic={preferences.preset === "Auto"} monitor={preferences.monitor}
          preset={effective} still={still} loop={loop} Poster={TreePoster} />
      )}
    </div>
  );
}

export function TreePoster({ still, loop }: { still: string; loop?: string }) {
  const [failed, setFailed] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="christmas-tree-poster" src={loop && !failed ? loop : still} onError={() => setFailed(true)} alt="" />;
}

export function SeasonalExperience() {
  const { active } = useSeason();
  const pathname = usePathname();
  return active && pathname === "/" ? <HybridDecoration /> : null;
}
