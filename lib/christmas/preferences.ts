export const presets = ["Auto", "Low", "Medium", "High", "Ultra", "Cinematic"] as const;
export type Preset = (typeof presets)[number];
export type Season = "auto" | "on" | "off";

export const sliders = [
  { key: "resolution", label: "Escala de resolução", min: .5, max: 1.25, step: .05 },
  { key: "dpr", label: "Limite de DPR", min: .75, max: 3, step: .25 },
  { key: "particles", label: "Partículas", min: 200, max: 14000, step: 200 },
  { key: "wind", label: "Vento", min: 0, max: 2, step: .1 },
  { key: "turbulence", label: "Turbulência", min: 0, max: 2, step: .1 },
  { key: "detail", label: "Detalhe da vegetação", min: 1, max: 5, step: 1 },
  { key: "textures", label: "Resolução das texturas", min: 64, max: 512, step: 64 },
  { key: "shadows", label: "Resolução das sombras", min: 0, max: 4096, step: 512 },
  { key: "bloom", label: "Bloom", min: 0, max: 1.5, step: .05 },
  { key: "occlusion", label: "Oclusão ambiente", min: 0, max: 1, step: .05 },
  { key: "reflections", label: "Reflexos", min: 0, max: 2, step: .1 },
  { key: "focus", label: "Profundidade de campo", min: 0, max: 1, step: .05 },
  { key: "atmosphere", label: "Névoa atmosférica", min: 0, max: 1, step: .05 },
  { key: "camera", label: "Movimento da câmera", min: 0, max: 1, step: .05 },
  { key: "interaction", label: "Intensidade das interações", min: 0, max: 2, step: .1 },
] as const;

export type Graphics = Record<(typeof sliders)[number]["key"], number>;
const low: Graphics = {
  resolution: .75, dpr: 1, particles: 800, wind: 1, turbulence: .65, detail: 1,
  textures: 64, shadows: 0, bloom: 0, occlusion: 0, reflections: .55, focus: 0,
  atmosphere: .25, camera: .35, interaction: 1,
};
export const levels: Record<Exclude<Preset, "Auto">, Graphics> = {
  Low: low,
  Medium: { ...low, resolution: 1, dpr: 1.25, particles: 2400, detail: 2, textures: 128, shadows: 512, bloom: .24, reflections: .8, atmosphere: .42 },
  High: { ...low, resolution: 1, dpr: 1.5, particles: 4400, detail: 3, textures: 256, shadows: 1024, bloom: .38, occlusion: .25, reflections: 1, atmosphere: .55, camera: .45 },
  Ultra: { ...low, resolution: 1, dpr: 2, particles: 8200, detail: 4, textures: 384, shadows: 2048, bloom: .55, occlusion: .55, reflections: 1.25, focus: .18, atmosphere: .72, camera: .55 },
  Cinematic: { ...low, resolution: 1.1, dpr: 2.5, particles: 14000, detail: 5, textures: 512, shadows: 4096, bloom: .72, occlusion: .8, reflections: 1.5, focus: .42, atmosphere: .9, camera: .65 },
};

export type Preferences = {
  season: Season;
  animate: boolean;
  preset: Preset;
  overrides: Partial<Graphics>;
  monitor: boolean;
};

export const preferenceKey = "mural-christmas-v1";
export const defaults: Preferences = { season: "auto", animate: true, preset: "Auto", overrides: {}, monitor: false };
const december = new Intl.DateTimeFormat("en", { timeZone: "America/Porto_Velho", month: "numeric" });

export function isChristmas(season: Season, now = new Date()) {
  return season === "on" || (season === "auto" && december.format(now) === "12");
}

export function readPreferences(raw: string | null): Preferences {
  if (!raw) return defaults;
  try {
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return defaults;
    const overrides: Partial<Graphics> = {};
    for (const { key, min, max } of sliders) {
      const value = saved.overrides?.[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        overrides[key] = Math.max(min, Math.min(max, value));
      }
    }
    return {
      season: saved.season === "on" || saved.season === "off" ? saved.season : "auto",
      animate: saved.animate !== false,
      monitor: saved.monitor === true,
      preset: presets.includes(saved.preset) ? saved.preset : "Auto",
      overrides,
    };
  } catch {
    return defaults;
  }
}

export function effectiveGraphics(preferences: Preferences, compact: boolean): Graphics {
  const base = preferences.preset === "Auto" ? (compact ? "Low" : "High") : preferences.preset;
  return { ...levels[base], ...preferences.overrides };
}
