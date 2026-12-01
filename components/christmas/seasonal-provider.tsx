"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { defaults, effectiveGraphics, isChristmas, preferenceKey, readPreferences, type Graphics, type Preferences } from "@/lib/christmas/preferences";

const SeasonalContext = createContext({
  preferences: defaults,
  active: false,
  cinema: false,
  openCinema: () => {},
  closeCinema: () => {},
  motion: false,
  graphics: effectiveGraphics(defaults, false),
  update: (_patch: Partial<Preferences>) => {},
});

export function SeasonalProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(defaults);
  const [cinema, setCinema] = useState(false);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [compact, setCompact] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let stored: string | null = null;
    try { stored = localStorage.getItem(preferenceKey); } catch {}
    setPreferences(readPreferences(stored));
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const compactScreen = matchMedia("(max-width: 900px), (pointer: coarse)");
    const synchronize = () => {
      setReduced(reducedMotion.matches);
      setCompact(compactScreen.matches);
      setNow(new Date());
    };
    synchronize();
    setReady(true);
    reducedMotion.addEventListener("change", synchronize);
    compactScreen.addEventListener("change", synchronize);
    window.addEventListener("focus", synchronize);
    const timer = window.setInterval(synchronize, 30_000);
    return () => {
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
    try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch {}
  }, [preferences, ready]);

  return (
    <SeasonalContext.Provider value={{
      active, cinema: active && cinema, preferences, motion, graphics,
      openCinema: () => setCinema(true),
      closeCinema: () => setCinema(false),
      update: (patch) => setPreferences((current) => ({ ...current, ...patch })),
    }}>
      {children}
    </SeasonalContext.Provider>
  );
}

export const useSeason = () => useContext(SeasonalContext);
