"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { defaults, effectiveGraphics, isChristmas, preferenceKey, readPreferences, type Graphics, type Preferences } from "@/lib/christmas/preferences";

type SeasonalState = {
  preferences: Preferences;
  active: boolean;
  cinema: boolean;
  motion: boolean;
  graphics: Graphics;
  openCinema: () => void;
  closeCinema: () => void;
  update: (patch: Partial<Preferences>) => void;
};

const SeasonalContext = createContext<SeasonalState | null>(null);

export function SeasonalProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(defaults);
  const [cinema, setCinema] = useState(false);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [compact, setCompact] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const compactScreen = matchMedia("(max-width: 900px), (pointer: coarse)");
    const synchronize = () => {
      setReduced(reducedMotion.matches);
      setCompact(compactScreen.matches);
      setNow(new Date());
    };
    const initialize = requestAnimationFrame(() => {
      let stored: string | null = null;
      try { stored = localStorage.getItem(preferenceKey); } catch {
        // Storage can be unavailable in restricted browsing modes.
      }
      setPreferences(readPreferences(stored));
      synchronize();
      setReady(true);
    });
    reducedMotion.addEventListener("change", synchronize);
    compactScreen.addEventListener("change", synchronize);
    window.addEventListener("focus", synchronize);
    const timer = window.setInterval(synchronize, 30_000);
    return () => {
      cancelAnimationFrame(initialize);
      reducedMotion.removeEventListener("change", synchronize);
      compactScreen.removeEventListener("change", synchronize);
      window.removeEventListener("focus", synchronize);
      window.clearInterval(timer);
    };
  }, []);

  const active = !!now && isChristmas(preferences.season, now);
  const motion = ready && preferences.animate && !reduced;
  const graphics: Graphics = effectiveGraphics(preferences, compact);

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

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch {
      // The controls still work for this session.
    }
  }, [preferences, ready]);

  return (
    <SeasonalContext.Provider value={{
      active, cinema: active && cinema, preferences, motion, graphics,
      openCinema: () => setCinema(true),
      closeCinema: () => setCinema(false),
      update: (patch) => {
        if (patch.season === "off") setCinema(false);
        setPreferences((current) => ({ ...current, ...patch }));
      },
    }}>
      {children}
    </SeasonalContext.Provider>
  );
}

export function useSeason() {
  const season = useContext(SeasonalContext);
  if (!season) throw new Error("SeasonalProvider is required");
  return season;
}
