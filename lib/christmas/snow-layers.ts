export const snowPlanes = [
  { share: .50, size: 2.8, speed: 21, opacity: .50, drift: 13, blur: .08 },
  { share: .35, size: 5.5, speed: 37, opacity: .75, drift: 24, blur: .11 },
  { share: .15, size: 9.8, speed: 57, opacity: .64, drift: 38, blur: .24 },
] as const;

export function snowfallCount(presetParticles: number) {
  // 1.8 × the former 64% allocation. Extreme remains bounded.
  return Math.min(16_500, Math.round(presetParticles * .64 * 1.8));
}

export function snowPlaneCounts(count: number) {
  const distant = Math.round(count * snowPlanes[0].share);
  const middle = Math.round(count * snowPlanes[1].share);
  return [distant, middle, count - distant - middle] as const;
}

export function snowfallSeeds(count: number, random: () => number) {
  const seeds = new Float32Array(count * 4);
  let offset = 0;
  for (const [plane, total] of snowPlaneCounts(count).entries()) {
    for (let i = 0; i < total; i++, offset += 4) {
      let x = random();
      // Bias the closest flakes to the sides, with a smooth distribution.
      if (plane === 2 && random() < .72) {
        const edge = Math.pow(x, 1.8) * .39;
        x = random() < .5 ? edge : 1 - edge;
      }
      seeds.set([x, random(), random(), plane], offset);
    }
  }
  return seeds;
}

export function snowPointerForce(distance: number, radius: number, strength: number) {
  return Math.max(0, 1 - distance / radius) ** 2 * strength;
}
