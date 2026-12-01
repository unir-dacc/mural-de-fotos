import assert from "node:assert/strict";
import test from "node:test";
import { advancePendulum, bendBranch, damp, pointerFalloff, seededRandom, windField } from "../../lib/christmas/physics.ts";
import { defaults, effectiveGraphics, isChristmas, levels, readPreferences } from "../../lib/christmas/preferences.ts";

test("automatic season uses Porto Velho midnight and yields to manual choices", () => {
  const before = new Date("2026-12-01T03:59:59Z");
  const after = new Date("2026-12-01T04:00:00Z");
  const january = new Date("2027-01-01T04:00:00Z");
  assert.equal(isChristmas("auto", before), false);
  assert.equal(isChristmas("auto", after), true);
  assert.equal(isChristmas("auto", january), false);
  assert.equal(isChristmas("on", before), true);
  assert.equal(isChristmas("off", after), false);
});

test("saved values are constrained and manual presets retain their graphics on mobile", () => {
  assert.equal(readPreferences("null"), defaults);
  assert.equal(readPreferences("bad json"), defaults);
  const saved = readPreferences(JSON.stringify({ season: "off", preset: "Ultra", overrides: { dpr: 200, wind: -4 } }));
  assert.deepEqual(saved.overrides, { dpr: 3, wind: 0 });
  assert.equal(effectiveGraphics(saved, true).particles, levels.Ultra.particles);
  assert.equal(effectiveGraphics(defaults, true).particles, levels.Low.particles);
  assert.ok(levels.Cinematic.shadows > levels.Ultra.shadows);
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
