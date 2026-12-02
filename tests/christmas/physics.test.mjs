import assert from "node:assert/strict";
import test from "node:test";
import { advancePendulum, bendBranch, damp, pointerFalloff, seededRandom, windField } from "../../lib/christmas/physics.ts";
import { levels } from "../../lib/christmas/preferences.ts";
import { isChristmas } from "../../lib/christmas/season.ts";
import { createQualityController, frameMetrics, qualityCeiling } from "../../lib/christmas/adaptive-quality.ts";

test("automatic season uses Porto Velho midnight at both boundaries", () => {
  assert.equal(isChristmas(new Date("2026-12-01T03:59:59Z")), false);
  assert.equal(isChristmas(new Date("2026-12-01T04:00:00Z")), true);
  assert.equal(isChristmas(new Date("2027-01-01T03:59:59Z")), true);
  assert.equal(isChristmas(new Date("2027-01-01T04:00:00Z")), false);
});

test("quality budget uses render area and DPR, and retains all tiers", () => {
  assert.equal(qualityCeiling(390, 844, 3), 1);
  assert.equal(qualityCeiling(1920, 1080, 1), 5);
  assert.equal(qualityCeiling(1920, 1080, 2), 4);
  assert.equal(qualityCeiling(3840, 2160, 2), 3);
  assert.ok(levels.Extreme.shadows > levels.Ultra.shadows);
});

test("quality waits for stable windows and never repeats a failed promotion", () => {
  const controller = createQualityController(5);
  const fast = frameMetrics(Array(120).fill(16.67));
  const slow = frameMetrics(Array(84).fill(24));
  assert.equal(controller.observe(fast, 2000), undefined);
  for (const time of [5000, 7000, 9000]) assert.equal(controller.observe(fast, time), undefined);
  assert.equal(controller.observe(fast, 12000), "Medium");
  assert.equal(controller.observe(slow, 14000), undefined);
  assert.equal(controller.observe(slow, 16000), undefined);
  assert.equal(controller.observe(fast, 18000), undefined);
  assert.equal(controller.observe(slow, 20000), undefined);
  assert.equal(controller.observe(slow, 22000), "Lite");
  for (let time = 24000; time < 60000; time += 2000) assert.equal(controller.observe(fast, time), undefined);
  assert.equal(controller.observe(slow, 60000), undefined);
  assert.equal(controller.observe(slow, 62000), "Fallback");
});

test("all higher tiers can be reached after sustained frame and render headroom", () => {
  const controller = createQualityController(5);
  const fast = frameMetrics([...Array(119).fill(16), 46]);
  assert.equal(fast.p95, 16);
  for (const time of [5000, 7000, 9000, 12000]) assert.equal(controller.observe({ ...fast, renderTime: 10 }, time), undefined);
  for (const time of [14000, 16000, 18000]) assert.equal(controller.observe(fast, time), undefined);
  assert.equal(controller.observe(fast, 20000), "Medium");
  for (const [index, preset] of ["High", "Ultra", "Extreme"].entries()) {
    const start = 22000 + index * 12000;
    for (const time of [start, start + 2000, start + 4000, start + 6000, start + 8000]) assert.equal(controller.observe(fast, time), undefined);
    assert.equal(controller.observe(fast, start + 10000), preset);
  }
  assert.equal(controller.unavailable(70000), "Lite");
  assert.equal(controller.observe(fast, 90000), undefined);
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
