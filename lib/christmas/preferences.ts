export const presets = ["Auto", "Fallback", "Lite", "Medium", "High", "Ultra", "Extreme"] as const;
export type Preset = (typeof presets)[number];
export type Quality = Exclude<Preset, "Auto">;

export type Graphics = Record<
  "resolution" | "dpr" | "particles" | "wind" | "turbulence" | "detail" | "textures" | "shadows" |
  "bloom" | "occlusion" | "reflections" | "atmosphere" | "camera" | "interaction", number
>;
const low: Graphics = {
  resolution: .75, dpr: 1, particles: 800, wind: 1, turbulence: .65, detail: 1,
  textures: 64, shadows: 0, bloom: 0, occlusion: 0, reflections: .55,
  atmosphere: .25, camera: .35, interaction: 1,
};
export const levels: Record<Quality, Graphics> = {
  Fallback: low,
  Lite: low,
  Medium: { ...low, resolution: 1, dpr: 1.25, particles: 2400, detail: 2, textures: 128, shadows: 512, bloom: .24, reflections: .8, atmosphere: .42 },
  High: { ...low, resolution: 1, dpr: 1.5, particles: 4400, detail: 3, textures: 256, shadows: 1024, bloom: .38, occlusion: .25, reflections: 1, atmosphere: .55, camera: .45 },
  Ultra: { ...low, resolution: 1, dpr: 2, particles: 8200, detail: 4, textures: 384, shadows: 2048, bloom: .55, occlusion: .55, reflections: 1.25, atmosphere: .72, camera: .55 },
  Extreme: { ...low, resolution: 1.1, dpr: 2.5, particles: 14000, detail: 5, textures: 512, shadows: 4096, bloom: .72, occlusion: .8, reflections: 1.5, atmosphere: .9, camera: .65 },
};
