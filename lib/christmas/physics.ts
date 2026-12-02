const tau = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);

export function seededRandom(seed: number) {
  return () => {
    seed += 0x6d2b79f5;
    let hash = Math.imul(seed ^ (seed >>> 15), seed | 1);
    hash ^= hash + Math.imul(hash ^ (hash >>> 7), hash | 61);
    return ((hash ^ (hash >>> 14)) >>> 0) / 4294967296;
  };
}

function lattice(x: number) {
  const hashed = Math.sin(x * 127.1) * 43758.5453;
  return hashed - Math.floor(hashed);
}

function noise(x: number) {
  const base = Math.floor(x);
  return lattice(base) + (lattice(base + 1) - lattice(base)) * smooth(x - base);
}

export function windField(time: number, strength: number, turbulence: number) {
  const gust = noise(time * .37) * .65 + noise(time * .81 + 3) * .25 + noise(time * 1.63 + 9) * .1;
  return [
    strength * (.62 + gust * (.45 + turbulence * .65)),
    strength * (noise(time * .33 + 5) - .5) * .5,
    strength * (noise(time * .49 + 7) - .46) * (.35 + turbulence * .42),
  ] as const;
}

export type Vector = { x: number; y: number; z: number };
export type Pendulum = { angle: number; velocity: number };

export function advancePendulum(state: Pendulum, dt: number, length: number, mass: number, force: number, damping: number) {
  const stepCount = Math.max(1, Math.ceil(dt * 120));
  const step = dt / stepCount;
  for (let i = 0; i < stepCount; i++) {
    const acceleration = (force / mass - 9.81 * Math.sin(state.angle)) / length - damping * state.velocity;
    state.velocity += acceleration * step;
    state.angle += state.velocity * step;
  }
}

export function damp(current: number, target: number, rate: number, dt: number) {
  return target + (current - target) * Math.exp(-rate * dt);
}

export function pointerFalloff(distance: number) {
  return 1 - smooth(clamp((distance - .04) / 1.16));
}

/** Mirrors foliageGLSL so ornaments and lights follow the vertex that supports them. */
export function bendBranch(point: Vector, root: Vector, phase: number, time: number, wind: Vector, pointer: Vector, interaction: number, out: Vector) {
  const reach = Math.min(1.5, Math.hypot(point.x - root.x, point.z - root.z));
  const stiffness = reach * reach * (.23 + point.y * .12);
  const flutter = Math.sin(time * (1.3 + .25 * Math.sin(phase)) + phase + point.y * 2.3);
  const dx = point.x - pointer.x;
  const dy = point.y - pointer.y;
  const dz = point.z - pointer.z;
  const distance = Math.hypot(dx, dy, dz);
  const repel = interaction * pointerFalloff(distance) * reach * .42 / Math.max(distance, .08);
  out.x = point.x + stiffness * (wind.x * .13 + flutter * .043) + dx * repel;
  out.y = point.y + stiffness * (wind.y * .1 + flutter * .023) + dy * repel;
  out.z = point.z + stiffness * (wind.z * .17 + Math.cos(time * 1.41 + phase) * .049) + dz * repel;
}

export const branchPhase = (random: () => number) => random() * tau;
