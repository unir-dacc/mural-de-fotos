"use client";

import { usePathname } from "next/navigation";
import bundledManifest from "@/public/christmas/manifest.json";
import { graphicsDirectory, parseManifest, type AssetManifest } from "@/lib/christmas/asset-manifest";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Quality } from "@/lib/christmas/preferences";
import { isChristmas, legacyPreferenceKey } from "@/lib/christmas/season";

type SeasonalState = {
  manifest: AssetManifest;
  active: boolean;
  motion: boolean;
  quality: Quality;
  setQuality: (quality: Quality) => void;
};

const SeasonalContext = createContext<SeasonalState | null>(null);
export const bundledSeasonalManifest = parseManifest(bundledManifest);

export function SeasonalProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [manifest, setManifest] = useState(bundledSeasonalManifest);
  const [quality, setQuality] = useState<Quality>("Medium");
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const synchronize = () => {
      setReduced(reducedMotion.matches);
      setNow(new Date());
    };
    const initialize = requestAnimationFrame(() => {
      try { localStorage.removeItem(legacyPreferenceKey); } catch {
        // Storage can be unavailable in restricted browsing modes.
      }
      synchronize();
      setReady(true);
    });
    reducedMotion.addEventListener("change", synchronize);
    window.addEventListener("focus", synchronize);
    const timer = window.setInterval(synchronize, 30_000);
    return () => {
      cancelAnimationFrame(initialize);
      reducedMotion.removeEventListener("change", synchronize);
      window.removeEventListener("focus", synchronize);
      window.clearInterval(timer);
    };
  }, []);

  const active = !!now && isChristmas(now);
  useEffect(() => {
    if (!active || pathname !== "/") return;
    const controller = new AbortController();
    fetch(`${graphicsDirectory}/manifest.json`, { cache: "no-cache", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Missing Christmas release");
        return response.json();
      })
      .then(parseManifest)
      .then(setManifest)
      .catch(() => {
        // Keep the release shipped with this build when revalidation fails.
      });
    return () => controller.abort();
  }, [active, pathname]);

  const motion = ready && !reduced;

  useEffect(() => {
    if (!ready) return;
    if (active) document.documentElement.dataset.season = "christmas";
    else delete document.documentElement.dataset.season;
  }, [active, ready]);

  useEffect(() => {
    if (!ready) return;
    if (motion) delete document.documentElement.dataset.seasonStill;
    else document.documentElement.dataset.seasonStill = "";
  }, [motion, ready]);

  return (
    <SeasonalContext.Provider value={{ active, motion, manifest, quality, setQuality }}>
      {children}
    </SeasonalContext.Provider>
  );
}

export function useSeason() {
  const season = useContext(SeasonalContext);
  if (!season) throw new Error("SeasonalProvider is required");
  return season;
}
