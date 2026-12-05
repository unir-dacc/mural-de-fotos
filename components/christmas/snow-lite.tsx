"use client";

import { useEffect, useRef } from "react";
import { seededRandom, windField } from "@/lib/christmas/physics";
import { snowPlanes, snowfallSeeds, snowPointerForce } from "@/lib/christmas/snow-layers";
import { observeSnowMask } from "./snow-mask";

function snowSprite(plane: number, dark: boolean) {
  const image = document.createElement("canvas");
  image.width = image.height = 40;
  const ctx = image.getContext("2d");
  if (!ctx) return image;
  const gradient = ctx.createRadialGradient(18, 17, 2, 20, 20, 19);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(plane === 2 ? .30 : .62, plane === 1 ? "#fff6e6" : "#f2faff");
  gradient.addColorStop(.76, dark ? "#c9e3f694" : "#62778d9e");
  gradient.addColorStop(1, "#ffffff00");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const angle = 2 * Math.PI * i / 24;
    const radius = plane === 2 ? 19 : 16 + Math.cos(angle * 6) * 3;
    const x = 20 + Math.cos(angle) * radius, y = 20 + Math.sin(angle) * radius;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  return image;
}

export default function SnowLite({ dark }: { dark: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    const ctx = target?.getContext("2d");
    if (!target || !ctx) return;

    const count = matchMedia("(max-width: 767px)").matches ? 260 : 480;
    const seeds = snowfallSeeds(count, seededRandom(7751));
    const sprites = snowPlanes.map((_, index) => snowSprite(index, dark));
    const protection = observeSnowMask(target, () => {});
    let frame = 0;
    let previous = 0;
    let time = 0;
    let width = 1, height = 1, scale = 1;
    let x = -1000, y = -1000, force = 0, hovering = false;

    function size() {
      if (!target) return;
      width = Math.max(1, target.clientWidth);
      height = Math.max(1, target.clientHeight);
      scale = Math.min(1, Math.sqrt(1_350_000 / (width * height)));
      target.width = Math.ceil(width * scale);
      target.height = Math.ceil(height * scale);
    }

    function draw(timestamp: number) {
      frame = 0;
      if (!ctx || !target || document.hidden) return;
      const elapsed = previous ? timestamp - previous : 34;
      if (elapsed >= 30) {
        previous = timestamp;
        const dt = Math.min(.06, elapsed * .001);
        time += dt;
        force += ((hovering ? 1 : 0) - force) * (1 - Math.exp(-dt * 7));
        const [wind] = windField(time, 1, .65);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.clearRect(0, 0, width, height);
        for (let i = 0; i < seeds.length; i += 4) {
          const seed = seeds[i + 2], plane = seeds[i + 3], layer = snowPlanes[plane];
          const size = layer.size * (1.05 + seed * 1.05);
          const speed = layer.speed * Math.sqrt((.68 + seed * .88) / (.72 + seed * .7));
          const spanX = width + 60, spanY = height + 60;
          const wave = Math.sin(time * (.77 + seed) + seed * 25);
          const fine = Math.sin(time * 1.54 + seeds[i + 1] * 11 + seed * 9);
          let px = ((seeds[i] * spanX + time * (4 + plane * 4) + (wave + fine * .33) * layer.drift + wind * 14) % spanX + spanX) % spanX - 30;
          let py = (seeds[i + 1] * spanY + time * speed) % spanY - 30;
          if (force > .01) {
            const dx = px - x, dy = py - y;
            const distance = Math.hypot(dx, dy);
            const strength = snowPointerForce(distance, 90 + plane * 24, force) * 32;
            px += dx / Math.max(10, distance) * strength;
            py += dy / Math.max(10, distance) * strength;
          }
          ctx.globalAlpha = layer.opacity * (.54 + seed * .46);
          ctx.drawImage(sprites[plane], px - size / 2, py - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "destination-out";
        ctx.drawImage(protection.mask, 0, 0, width, height);
        ctx.globalCompositeOperation = "source-over";
      }
      frame = requestAnimationFrame(draw);
    }

    function pointer(event: PointerEvent) {
      hovering = event.pointerType !== "touch";
      x = event.clientX;
      y = event.clientY;
    }
    function leave() { hovering = false; }
    function visible() {
      cancelAnimationFrame(frame);
      previous = 0;
      if (!document.hidden) frame = requestAnimationFrame(draw);
    }

    target.dataset.snowParticles = String(count);
    size();
    visible();
    window.addEventListener("resize", size, { passive: true });
    window.addEventListener("pointermove", pointer, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelAnimationFrame(frame);
      protection.dispose();
      window.removeEventListener("resize", size);
      window.removeEventListener("pointermove", pointer);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [dark]);

  return <canvas ref={canvas} className="christmas-snow-lite" />;
}
