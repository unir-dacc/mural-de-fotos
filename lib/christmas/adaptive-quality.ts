import type { Quality } from "./preferences";

export const qualityOrder: readonly Quality[] = ["Fallback", "Lite", "Medium", "High", "Ultra", "Extreme"];
export const tuning = {
  warmupMs: 3000, sampleMs: 2000, cooldownMs: 12000,
  goodWindows: 4, badWindows: 2,
  goodFps: 57, goodFrameMs: 17.6, goodP95Ms: 21, goodRenderMs: 9,
  badFps: 46, badFrameMs: 22, badP95Ms: 32,
};

export function frameMetrics(intervals: number[]) {
  const sorted = intervals.slice().sort((a, b) => a - b);
  const frameTime = sorted.reduce((sum, interval) => sum + interval, 0) / (sorted.length || 1);
  return {
    fps: frameTime ? 1000 / frameTime : 0,
    frameTime,
    p95: sorted[Math.ceil(sorted.length * .95) - 1] ?? 0,
  };
}

export function qualityCeiling(width: number, height: number, dpr: number) {
  if (width < 1680) return 1;
  const pixels = width * height * dpr ** 2;
  return pixels > 14_000_000 ? 3 : pixels > 7_000_000 ? 4 : 5;
}

type Sample = ReturnType<typeof frameMetrics> & { renderTime?: number };

export function createQualityController(ceiling: number) {
  let limit = ceiling;
  let level = 1;
  let good = 0;
  let bad = 0;
  let changedAt = 0;

  return {
    observe(sample: Sample, now: number) {
      if (!sample.fps) return;
      const stable = sample.fps >= tuning.goodFps && sample.frameTime <= tuning.goodFrameMs &&
        sample.p95 <= tuning.goodP95Ms && (sample.renderTime ?? 0) < tuning.goodRenderMs;
      const slow = sample.fps < tuning.badFps || sample.frameTime > tuning.badFrameMs || sample.p95 > tuning.badP95Ms;
      if (now < changedAt + tuning.warmupMs) return;
      good = stable ? good + 1 : 0;
      bad = slow ? bad + 1 : 0;
      if (bad >= tuning.badWindows && level > 0) {
        // Keep a failed trial out of the promotion path for this viewport session.
        level--;
        limit = level;
      } else if (good >= tuning.goodWindows && level < limit && now >= changedAt + tuning.cooldownMs) {
        level++;
      } else {
        return;
      }
      changedAt = now;
      good = bad = 0;
      return qualityOrder[level];
    },
    unavailable(now: number) {
      level = limit = 1;
      changedAt = now;
      good = bad = 0;
      return qualityOrder[level];
    },
  };
}
