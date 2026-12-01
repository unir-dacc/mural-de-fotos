"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useSeason } from "./seasonal-provider";
import type { HangingPhoto } from "./graphics-engine";

const GraphicsCanvas = dynamic(() => import("./graphics-canvas"), { ssr: false });
const Cinema = dynamic(() => import("./cinematic-experience"), { ssr: false });
const noPhotos: HangingPhoto[] = [];
const noop = () => {};

export function SeasonalExperience() {
  const { active, cinema, graphics, motion, preferences } = useSeason();
  const { resolvedTheme } = useTheme();
  const pathname = usePathname();
  if (!active) return null;
  if (cinema) return <Cinema />;

  if (pathname !== "/") return null;
  return (
    <div className="christmas-ambient">
      <GraphicsCanvas
        cinema={false}
        graphics={graphics}
        dark={resolvedTheme === "dark"}
        motion={motion}
        automatic={preferences.preset === "Auto"}
        monitor={preferences.monitor}
        preset={preferences.preset}
        photos={noPhotos}
        gift={-1}
        onGift={noop}
        onPhoto={noop}
      />
    </div>
  );
}
