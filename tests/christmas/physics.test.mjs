import assert from "node:assert/strict";
import test from "node:test";
import { advancePendulum, bendBranch, damp, pointerFalloff, seededRandom, windField } from "../../lib/christmas/physics.ts";
import { levels } from "../../lib/christmas/preferences.ts";
import { isChristmas } from "../../lib/christmas/season.ts";
import { createCriticalPerformanceCheck, frameMetrics } from "../../lib/christmas/adaptive-quality.ts";

test("automatic season uses Porto Velho midnight at both boundaries", () => {
  assert.equal(isChristmas(new Date("2026-12-01T03:59:59Z")), false);
  assert.equal(isChristmas(new Date("2026-12-01T04:00:00Z")), true);
  assert.equal(isChristmas(new Date("2027-01-01T03:59:59Z")), true);
  assert.equal(isChristmas(new Date("2027-01-01T04:00:00Z")), false);
});

test("quality changes only after three consecutive critical windows", () => {
  const check = createCriticalPerformanceCheck();
  const normal = frameMetrics(Array(125).fill(40));
  const critical = frameMetrics(Array(85).fill(60));
  const hitch = frameMetrics([...Array(110).fill(16.67), 6000]);
  assert.equal(hitch.p95, 16.67);
  assert.equal(check(critical), false);
  assert.equal(check(critical), false);
  assert.equal(check(hitch), false);
  assert.equal(check(critical), false);
  assert.equal(check(normal), false);
  assert.equal(check(critical), false);
  assert.equal(check(critical), false);
  assert.equal(check(critical), true);
  assert.ok(levels.Extreme.shadows > levels.Ultra.shadows);
});

test("seeding is reproducible and wind varies continuously", () => {
  const first = seededRandom(6);
  const second = seededRandom(6);
  for (let i = 0; i < 9; i++) assert.equal(first(), second());
  const atTime = windField(12, 1, 1);
  assert.notDeepEqual(atTime, windField(18, 1, 1));
  const next = windField(12.001, 1, 1);
  assert.ok(atTime.every((component, i) => Math.abs(component - next[i]) < .01));
  assert.ok(windField(12, 0, 1).every((component) => component === 0));
});

test("stationary pointer continues pushing a branch and leaves the trunk stable", () => {
  const root = { x: 0, y: 2, z: 0 };
  const tip = { x: 1, y: 2.04, z: 0 };
  const pointer = { x: .8, y: 2.04, z: 0 };
  const wind = { x: .4, y: 0, z: .5 };
  const free = { ...tip };
  const pressed = { ...tip };
  for (const time of [0, .1, 1, 2]) {
    bendBranch(tip, root, 1, time, wind, pointer, 0, free);
    bendBranch(tip, root, 1, time, wind, pointer, 1, pressed);
    assert.ok(pressed.x - free.x > .25);
  }
  const trunk = { ...root };
  bendBranch(root, root, 1, 2, wind, pointer, 1, trunk);
  assert.deepEqual(trunk, root);
  assert.equal(pointerFalloff(2), 0);
  assert.equal(pointerFalloff(0), 1);
});

test("pendulum settles under damping and has a stable equilibrium under steady wind", () => {
  const base = { angle: .4, velocity: 0 };
  const forced = { angle: 0, velocity: 0 };
  for (let i = 0; i < 480; i++) {
    advancePendulum(base, 1 / 60, .3, .5, 0, 2);
    advancePendulum(forced, 1 / 60, .3, .5, .45, 2);
  }
  assert.ok(Math.abs(base.angle) < .002);
  assert.ok(Math.abs(forced.angle - Math.asin(.45 / .5 / 9.81)) < .001);
  assert.ok(Math.abs(forced.velocity) < .002);
  assert.ok(Math.abs(damp(damp(1, 0, 8, .05), 0, 8, .05) - damp(1, 0, 8, .1)) < 1e-12);
});

test("the published assets match their manifest and provide mesh deformation data", async () => {
  const { readFile } = await import("node:fs/promises");
  const { createHash } = await import("node:crypto");
  const { parseManifest } = await import("../../lib/christmas/asset-manifest.ts");
  const directory = new URL("../../public/christmas/", import.meta.url);
  const manifest = parseManifest(JSON.parse(await readFile(new URL("manifest.json", directory), "utf8")));
  const needleCounts = new Map();
  assert.match(manifest.assets["sprig.webp"].path, /^sprig-[\da-f]+\.webp$/);
  for (const [key, { path, bytes, sha256 }] of Object.entries(manifest.assets)) {
    const file = await readFile(new URL(path, directory));
    assert.equal(file.length, bytes);
    assert.equal(createHash("sha256").update(file).digest("hex"), sha256);
    if (path.endsWith(".glb")) {
      assert.equal(file.readUInt32LE(0), 0x46546c67);
      const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
      assert.ok(gltf.extensionsRequired.includes("EXT_meshopt_compression"));
      const cards = gltf.meshes.find((mesh) => mesh.name === "Needle_cards");
      assert.ok(cards?.primitives.every(({ attributes }) => Number.isInteger(attributes.TEXCOORD_0)));
      const shoots = gltf.meshes.find((mesh) => mesh.name === "Fir shoots");
      assert.ok(shoots);
      needleCounts.set(key, gltf.accessors[shoots.primitives[0].attributes.POSITION].count);
      for (const { primitives } of gltf.meshes) for (const { attributes } of primitives) {
        assert.ok(Number.isInteger(attributes._BRANCHROOT));
        assert.ok(Number.isInteger(attributes._BRANCHPHASE));
      }
    }
  }
  const counts = ["medium.glb", "high.glb", "ultra.glb", "extreme.glb"].map((key) => needleCounts.get(key));
  assert.ok(counts.every((count, index) => Number.isInteger(count) && (index === 0 || count > counts[index - 1])));
  assert.throws(() => parseManifest({ schema: 1, assets: {} }), /Incomplete/);
  assert.throws(() => parseManifest({
    schema: 1,
    assets: { ...manifest.assets, "tree.webp": { ...manifest.assets["tree.webp"], path: "../tree.webp" } },
  }), /Invalid graphics asset/);
});

test("snow globe contains its particles and dissipates the initial impulse", async () => {
  const { createGlobeSnow, globeFloor, globeRadius } = await import("../../lib/christmas/globe-physics.ts");
  const snow = createGlobeSnow(300, seededRandom(295));
  const energy = () => snow.velocities.reduce((sum, velocity) => sum + velocity ** 2, 0);
  const initial = energy();
  for (let frame = 0; frame < 120; frame++) {
    snow.step(frame % 12 === 0 ? .14 : 1 / 60, frame / 60);
    for (let i = 0; i < snow.positions.length; i += 3) {
      const [x, y, z] = snow.positions.subarray(i, i + 3);
      assert.ok(y >= globeFloor - 1e-6);
      assert.ok(Math.hypot(x, y, z) <= globeRadius + 1e-6);
    }
  }
  assert.ok(energy() < initial * .04);
});

test("snow budgets are deterministic and allocate 50/35/15 depth layers", async () => {
  const { snowfallCount, snowPlaneCounts, snowfallSeeds } = await import("../../lib/christmas/snow-layers.ts");
  assert.equal(snowfallCount(2400), 2765);
  assert.equal(snowfallCount(14000), 16128);
  assert.deepEqual(snowPlaneCounts(1000), [500, 350, 150]);
  const seeds = snowfallSeeds(1000, seededRandom(7751));
  assert.deepEqual(seeds, snowfallSeeds(1000, seededRandom(7751)));
  const foregroundXs = Array.from({ length: 150 }, (_, i) => seeds[(i + 850) * 4]);
  assert.ok(foregroundXs.filter(x => x < .22 || x > .78).length > 95);
});

test("snow repulsion persists at a stationary pointer and fades with distance", async () => {
  const { snowPointerForce } = await import("../../lib/christmas/snow-layers.ts");
  const near = snowPointerForce(24, 115, .8);
  assert.ok(near > .4);
  assert.equal(near, snowPointerForce(24, 115, .8));
  assert.ok(snowPointerForce(75, 115, .8) < near);
  assert.equal(snowPointerForce(116, 115, .8), 0);
  assert.equal(snowPointerForce(24, 115, 0), 0);
});
