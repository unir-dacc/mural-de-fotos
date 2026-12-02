"use client";

import { usePathname } from "next/navigation";
import { assetUrl } from "@/lib/christmas/asset-manifest";
import { useSeason } from "./seasonal-provider";

export function ChristmasGarland() {
  const { active, manifest, motion, preferences } = useSeason();
  const pathname = usePathname();
  if (!active || pathname !== "/") return null;

  const sway = motion && preferences.preset !== "Fallback";
  // The transparent WebP is pre-rendered offline and owns no pointer events.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`christmas-garland${sway ? " christmas-garland-sway" : ""}`}
    src={assetUrl(manifest, "garland.webp")} alt="" aria-hidden="true" />;
}
