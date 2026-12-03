export const globeRadius = .94;
export const globeFloor = -.72;

export function createGlobeSnow(count: number, random = Math.random) {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const size = Float32Array.from({ length: count }, () => .5 + random());
  for (let i = 0; i < positions.length; i += 3) {
    let x, y, z;
    do {
      x = random() * 2 - 1;
      y = random() * 2 - 1;
      z = random() * 2 - 1;
    } while (y < globeFloor || x*x + y*y + z*z > globeRadius**2);
    positions.set([x, y, z], i);
    velocities.set([-z * 3.2 + random() - .5, .7 + random() * 1.8, x * 3.2 + random() - .5], i);
  }

  function step(delta: number, elapsed: number) {
    // Bounded substeps keep collisions stable when the browser drops a frame.
    let remaining = Math.min(.05, Math.max(0, delta));
    while (remaining > 0) {
      const dt = Math.min(remaining, 1 / 120);
      const drag = Math.exp(-3.3 * dt);
      const gust = Math.exp(-2.4 * elapsed);
      for (let i = 0; i < positions.length; i += 3) {
        let x = positions[i], y = positions[i + 1], z = positions[i + 2];
        let vx = (velocities[i] + dt * gust * (Math.sin(y * 9 + elapsed * 5) - z * 4)) * drag;
        let vy = (velocities[i + 1] + dt * (-.58 + gust * Math.cos(x * 8 + z * 3))) * drag;
        let vz = (velocities[i + 2] + dt * gust * (Math.cos(x * 8 - elapsed * 4) + x * 4)) * drag;
        x += vx * dt;
        y += vy * dt;
        z += vz * dt;
        if (y < globeFloor) {
          y = globeFloor;
          vy = Math.abs(vy) * .24;
          const horizontal = Math.hypot(x, z);
          const limit = Math.sqrt(globeRadius**2 - globeFloor**2);
          if (horizontal > limit) {
            x *= limit / horizontal;
            z *= limit / horizontal;
          }
        }
        const distance = Math.hypot(x, y, z);
        if (distance > globeRadius) {
          const nx = x / distance, ny = y / distance, nz = z / distance;
          x = nx * globeRadius;
          y = ny * globeRadius;
          z = nz * globeRadius;
          const outward = vx * nx + vy * ny + vz * nz;
          if (outward > 0) {
            vx -= 1.45 * outward * nx;
            vy -= 1.45 * outward * ny;
            vz -= 1.45 * outward * nz;
          }
        }
        positions[i] = x;
        positions[i + 1] = y;
        positions[i + 2] = z;
        velocities[i] = vx;
        velocities[i + 1] = vy;
        velocities[i + 2] = vz;
      }
      remaining -= dt;
    }
  }
  return { positions, velocities, size, step };
}
