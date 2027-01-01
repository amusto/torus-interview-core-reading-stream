import { acceptedByDevice } from './accept.ts';
import type { Config, Reading, WindowSummary } from './types.ts';

type WindowStats = {
  count: number;
  min: number;
  max: number;
  sum: number;
};

/**
 * Tier 1. Clean `readings` (given in arrival order) and summarize each
 * device's accepted readings per window. See "Rules" in the README.
 */
export function summarize(readings: Reading[], config: Config): WindowSummary[] {
  const { windowMs } = config;
  const summaries: WindowSummary[] = [];

  for (const [deviceId, accepted] of acceptedByDevice(readings, config)) {
    const windows = new Map<number, WindowStats>();

    for (const { ts, value } of accepted) {
      const windowStart = Math.floor(ts / windowMs) * windowMs;
      const stats = windows.get(windowStart);

      if (stats === undefined) {
        windows.set(windowStart, { count: 1, min: value, max: value, sum: value });
        continue;
      }

      stats.count += 1;
      stats.min = Math.min(stats.min, value);
      stats.max = Math.max(stats.max, value);
      stats.sum += value;
    }

    for (const [windowStart, stats] of windows) {
      summaries.push({
        deviceId,
        windowStart,
        count: stats.count,
        min: stats.min,
        max: stats.max,
        avg: stats.sum / stats.count,
      });
    }
  }

  return summaries.sort((left, right) => {
    if (left.deviceId < right.deviceId) return -1;
    if (left.deviceId > right.deviceId) return 1;
    return left.windowStart - right.windowStart;
  });
}
