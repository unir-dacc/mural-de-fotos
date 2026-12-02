"use client";

import { presets, type Graphics, type Preset } from "@/lib/christmas/preferences";
import type { PerformanceSample } from "./graphics-engine";

type Settings = { preset: Preset; wind?: number; particles?: number; animate: boolean; shaders: boolean };

export default function GraphicsDebug({ settings, onChange, preset, sample, graphics }: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  preset: Preset;
  sample: PerformanceSample | null;
  graphics: Graphics;
}) {
  return (
    <details className="christmas-meter fixed z-40 max-w-[calc(100%-1.5rem)]">
      <summary>Depuração natalina · {preset}</summary>
      <div className="grid gap-2">
        <label>Preset <select className="bg-[#081a14]" value={settings.preset}
          onChange={(event) => onChange({ preset: event.target.value as Preset })}>
          {presets.map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <label>Vento <input type="number" min="0" max="2" step=".1" value={graphics.wind}
          onChange={(event) => onChange({ wind: Math.min(2, Math.max(0, Number(event.target.value))) })} /></label>
        <label>Partículas <input type="number" min="200" max="14000" step="200" value={graphics.particles}
          onChange={(event) => onChange({ particles: Math.min(14000, Math.max(200, Number(event.target.value))) })} /></label>
        <label><input type="checkbox" checked={settings.animate} onChange={(event) => onChange({ animate: event.target.checked })} /> Animação</label>
        <label><input type="checkbox" checked={settings.shaders} onChange={(event) => onChange({ shaders: event.target.checked })} /> Diagnóstico GLSL no console</label>
        {sample && <output data-performance={JSON.stringify({ preset, ...sample })}>
          {`${sample.fps.toFixed(1)} FPS · ${sample.frameTime.toFixed(1)} ms · p95 ${sample.p95.toFixed(1)} ms\n${sample.calls} draw calls · ${sample.triangles} triângulos\n${sample.width} × ${sample.height} · DPR ${sample.dpr.toFixed(2)}\n${sample.renderer}`}
        </output>}
      </div>
    </details>
  );
}
