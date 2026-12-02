export const tuning = {
  warmupMs: 3000,
  sampleMs: 5000,
  criticalFrameMs: 55,
  criticalWindows: 3,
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

export function createCriticalPerformanceCheck() {
  let consecutive = 0;
  return ({ frameTime, p95 }: ReturnType<typeof frameMetrics>) => {
    const critical = frameTime >= tuning.criticalFrameMs && p95 >= tuning.criticalFrameMs;
    consecutive = critical ? consecutive + 1 : 0;
    return consecutive >= tuning.criticalWindows;
  };
}
