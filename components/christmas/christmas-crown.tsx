"use client";

import { useEffect, useRef } from "react";
import { assetUrl } from "@/lib/christmas/asset-manifest";
import { advancePendulum } from "@/lib/christmas/physics";
import { bundledSeasonalManifest, useSeason } from "./seasonal-provider";

function LightCord({ animate }: { animate: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const sway = { angle: 0, velocity: 0 };
    let width = 0;
    let height = 0;
    let frame = 0;
    let previousTime = 0;
    let visible = true;

    function paint(ctx: CanvasRenderingContext2D, time: number) {
      ctx.clearRect(0, 0, width, height);
      const anchor = height * .20;
      const drop = height * .40 + sway.angle * 15;
      const curve = (t: number) => anchor + 4 * drop * t * (1 - t);

      ctx.beginPath();
      ctx.moveTo(0, anchor);
      ctx.quadraticCurveTo(width / 2, anchor + 2 * drop, width, anchor);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#7a694a";
      ctx.stroke();

      const lamps = Math.min(25, Math.max(8, Math.round(width / 66)));
      for (let i = 0; i < lamps; i++) {
        const t = (i + .5) / lamps;
        const x = width * t;
        const y = curve(t);
        const pulse = .88 + .12 * Math.sin(time * 1.1 + i * 2.4);
        const glow = ctx.createRadialGradient(x, y + 5, 0, x, y + 5, 9);
        glow.addColorStop(0, `rgba(246, 176, 80, ${.32 * pulse})`);
        glow.addColorStop(1, "rgba(246, 176, 80, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - 9, y - 4, 18, 18);
        ctx.fillStyle = "#9c7b49";
        ctx.fillRect(x - 1.05, y, 2.1, 3);
        ctx.beginPath();
        ctx.ellipse(x, y + 4.6, 1.55, 2.45, sway.angle, 0, Math.PI * 2);
        ctx.fillStyle = i % 4 === 0 ? "#ffd08b" : "#ffe4ad";
        ctx.globalAlpha = pulse;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    function tick(now: number) {
      frame = 0;
      if (!context || !visible || document.hidden) return;
      const time = now / 1000;
      if (!previousTime || now - previousTime >= 32) {
        const dt = previousTime ? Math.min((now - previousTime) / 1000, .067) : 0;
        previousTime = now;
        advancePendulum(sway, dt, 1.7, .4, .18 * Math.sin(time * 1.2) + .09 * Math.sin(time * 2.3), 2.1);
        paint(context, time);
      }
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      frame = 0;
      previousTime = 0;
      if (animate && visible && !document.hidden) frame = requestAnimationFrame(tick);
    }

    const resize = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      const scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      paint(context, 0);
    });
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    resize.observe(canvas);
    intersection.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [animate]);

  return <canvas ref={ref} className="christmas-crown-cord" />;
}

export function ChristmasCrown() {
  const { active, manifest, motion, preferences } = useSeason();
  if (!active) return null;

  const animate = motion && preferences.preset !== "Fallback";
  const corners = ["left", "right"] as const;
  const artwork = corners.every((side) => Object.hasOwn(manifest.assets, `crown-${side}.webp`))
    ? manifest : bundledSeasonalManifest;

  return (
    <div className="christmas-crown" aria-hidden="true" data-animated={animate || undefined}>
      <LightCord animate={animate} />
      {corners.map((side) => (
        // The alpha channel and original aspect ratio preserve the silhouette of the Cycles render.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={side} className={`christmas-crown-branch christmas-crown-branch-${side}`}
          src={assetUrl(artwork, `crown-${side}.webp`)} alt="" />
      ))}
    </div>
  );
}
