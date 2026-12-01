"use client";

import { useEffect, useRef, useState } from "react";
import type { Graphics } from "@/lib/christmas/preferences";
import { createGraphics, type HangingPhoto, type PerformanceSample } from "./graphics-engine";

type Props = {
  cinema: boolean;
  graphics: Graphics;
  dark: boolean;
  motion: boolean;
  automatic: boolean;
  monitor: boolean;
  paused?: boolean;
  preset: string;
  photos: HangingPhoto[];
  gift: number;
  onGift: () => void;
  onPhoto: (id: string) => void;
};

export default function GraphicsCanvas(props: Props) {
  // Recreating the renderer also replaces the DOM canvas and its WebGL context.
  const key = JSON.stringify([props.cinema, props.graphics, props.dark, props.motion, props.automatic]);
  return <CanvasInstance key={key} {...props} />;
}

function CanvasInstance({ cinema, graphics, dark, motion, automatic, monitor, paused = false, preset, photos, gift, onGift, onPhoto }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createGraphics> | null>(null);
  const current = useRef({ photos, monitor, paused, onGift, onPhoto, gift });
  const [unavailable, setUnavailable] = useState(false);
  const [sample, setSample] = useState<PerformanceSample | null>(null);
  const [attempt, setAttempt] = useState(0);
  const initial = useRef({ cinema, graphics, dark, motion, automatic });

  useEffect(() => {
    current.current = { photos, monitor, paused, onGift, onPhoto, gift };
  }, [photos, monitor, paused, onGift, onPhoto, gift]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!canvas.current) return;
      try {
        const newEngine = createGraphics(canvas.current, {
          ...initial.current,
          onGift: () => current.current.onGift(),
          onPhoto: (id) => current.current.onPhoto(id),
          onUnavailable: () => setUnavailable(true),
        });
        engine.current = newEngine;
        newEngine.setPaused(current.current.paused);
        newEngine.setPhotos(current.current.photos);
        newEngine.setMonitor(current.current.monitor ? setSample : undefined);
        if (current.current.gift >= 0) newEngine.setGift(current.current.gift);
      } catch {
        canvas.current?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
        setUnavailable(true);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      engine.current?.dispose();
      engine.current = null;
    };
  }, [attempt]);

  useEffect(() => { engine.current?.setPhotos(photos); }, [photos]);
  useEffect(() => { engine.current?.setPaused(paused); }, [paused]);
  useEffect(() => { engine.current?.setMonitor(monitor ? setSample : undefined); }, [monitor]);
  useEffect(() => { engine.current?.setGift(gift); }, [gift]);

  if (unavailable) {
    if (!cinema) return null;
    return (
      <div role="status" className="christmas-panel absolute inset-x-4 top-1/2 mx-auto max-w-sm p-5 text-center">
        <p>WebGL2 indisponível. Você pode voltar ao mural e continuar navegando.</p>
        <button type="button" className="mt-3 underline underline-offset-4" onClick={() => {
          setSample(null);
          setUnavailable(false);
          setAttempt((value) => value + 1);
        }}>Tentar renderizar novamente</button>
      </div>
    );
  }
  return (
    <>
      <canvas ref={canvas} aria-hidden="true" data-christmas-canvas={cinema ? "cinematic" : "ambient"} />
      {monitor && sample && (
        <output
          aria-live="off"
          aria-label="Métricas gráficas"
          className="christmas-meter"
          data-testid="christmas-performance"
          data-performance={JSON.stringify({ ...sample, preset })}
        >
          {[
            sample.fps ? `${sample.fps.toFixed(1)} FPS · ${sample.frameTime.toFixed(1)} ms/quadro · p95 ${sample.p95.toFixed(1)} ms` : "Quadro estático",
            `Render CPU ${sample.renderTime.toFixed(1)} ms · ${sample.calls.toLocaleString("pt-BR")} draw calls`,
            `${sample.triangles.toLocaleString("pt-BR")} triângulos · ${sample.particles.toLocaleString("pt-BR")} partículas`,
            `${sample.geometries} geometrias · ${sample.textures} texturas`,
            `${sample.width} × ${sample.height} · DPR ${sample.dpr.toFixed(2)} · ${preset}`,
            sample.renderer,
          ].join("\n")}
        </output>
      )}
    </>
  );
}
