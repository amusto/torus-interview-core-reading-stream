import type { Config, Reading, WindowSummary } from './types.ts';

type WindowStats = {
  count: number;
  min: number;
  max: number;
  sum: number;
};

type DeviceState = {
  seenSequences: Set<number>;
  newestAcceptedTs: number;
  windows: Map<number, WindowStats>;
};


/**
 * Tier 1. Clean `readings` (given in arrival order) and summarize each
 * device's accepted readings per window. See "Rules" in the README.
 */
export function summarize(readings: Reading[], config: Config): WindowSummary[] {

  const devices = new Map<string, DeviceState>();
  const { windowMs, maxLatenessMs, validRange } = config;

  for (const { deviceId, ts, seq, value } of readings) {
    let device = devices.get(deviceId);
    if (device === undefined) {
      device = {
        seenSequences: new Set(),
        newestAcceptedTs: Number.NEGATIVE_INFINITY,
        windows: new Map(),
      };
      devices.set(deviceId, device);
    }

    if (device.seenSequences.has(seq)) continue;
    // The first arrival claims its sequence number even if rejected.
    device.seenSequences.add(seq);

    if (
      value === null ||
      !Number.isFinite(value) ||
      value < validRange.min ||
      value > validRange.max
    ) {
      continue;
    }

    if (ts < device.newestAcceptedTs - maxLatenessMs) continue;
    device.newestAcceptedTs = Math.max(device.newestAcceptedTs, ts);

    const windowStart = Math.floor(ts / windowMs) * windowMs;
    const stats = device.windows.get(windowStart);

    if (stats === undefined) {
      device.windows.set(windowStart, {
        count: 1,
        min: value,
        max: value,
        sum: value,
      });
      continue;
    }

    stats.count += 1;
    stats.min = Math.min(stats.min, value);
    stats.max = Math.max(stats.max, value);
    stats.sum += value;
  }

  const summaries: WindowSummary[] = [];
  for (const [deviceId, device] of devices) {
    for (const [windowStart, stats] of device.windows) {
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
