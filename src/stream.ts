import type { Config, Reading, WindowSummary } from './types.ts';

export type Stream = {
  /** Accept one reading, in arrival order. Returns any windows that just became final. */
  push(reading: Reading): WindowSummary[];
  /** The input is over. Returns every window still open. */
  end(): WindowSummary[];
};

type WindowStats = {
  count: number;
  min: number;
  max: number;
  sum: number;
};

type DeviceState = {
  newestAcceptedTs: number;
  /** `seq` -> `ts` of arrivals, accepted or not, that are not yet behind the cutoff. */
  recentSeqs: Map<number, number>;
  /** Open windows only, keyed by `windowStart`. */
  windows: Map<number, WindowStats>;
};

/**
 * Tier 2. A streaming version of `summarize` that holds bounded memory.
 * See "Tier 2" in the README.
 *
 * Each device has a cutoff, `newestAcceptedTs - maxLatenessMs`, that never moves
 * back. Any reading behind it is too late, so once the cutoff passes:
 * - the end of a window, that window is final and can be returned;
 * - the `ts` of a `seq`, that `seq` can be forgotten. A resend has the same `ts`
 *   as the original, so it would be dropped as too late anyway.
 *
 * Only accepted readings move the cutoff, so a device that sends nothing but
 * invalid readings keeps their `seq`s until it sends a valid one.
 */
export function createStream(config: Config): Stream {
  const { push, end } = createInspectableStream(config);
  return { push, end };
}

/** For tests only: `createStream` plus a count of the entries it is holding. */
export function createInspectableStream(config: Config): Stream & { stateSize(): number } {
  const { windowMs, maxLatenessMs, validRange } = config;
  const devices = new Map<string, DeviceState>();

  function push({ deviceId, ts, seq, value }: Reading): WindowSummary[] {
    let device = devices.get(deviceId);
    if (device === undefined) {
      device = {
        newestAcceptedTs: Number.NEGATIVE_INFINITY,
        recentSeqs: new Map(),
        windows: new Map(),
      };
      devices.set(deviceId, device);
    }

    // Too late. No need to record the seq, because a resend would be too late as well.
    if (ts < device.newestAcceptedTs - maxLatenessMs) return [];

    if (device.recentSeqs.has(seq)) return [];
    // The first arrival claims its sequence number even if its value is invalid.
    device.recentSeqs.set(seq, ts);

    if (
      value === null ||
      !Number.isFinite(value) ||
      value < validRange.min ||
      value > validRange.max
    ) {
      return [];
    }

    addToWindow(device.windows, Math.floor(ts / windowMs) * windowMs, value);

    // An older reading leaves the cutoff where it is, so nothing can close.
    if (ts <= device.newestAcceptedTs) return [];
    device.newestAcceptedTs = ts;

    const cutoff = ts - maxLatenessMs;
    forgetSeqsBefore(device.recentSeqs, cutoff);
    return closeWindows(deviceId, device.windows, cutoff, windowMs);
  }

  function end(): WindowSummary[] {
    const remaining: WindowSummary[] = [];
    for (const [deviceId, { windows }] of devices) {
      for (const [windowStart, stats] of windows) {
        remaining.push(toSummary(deviceId, windowStart, stats));
      }
    }
    devices.clear();
    return remaining;
  }

  function stateSize(): number {
    let size = 0;
    for (const { recentSeqs, windows } of devices.values()) size += recentSeqs.size + windows.size;
    return size;
  }

  return { push, end, stateSize };
}

function addToWindow(windows: Map<number, WindowStats>, windowStart: number, value: number): void {
  const stats = windows.get(windowStart);
  if (stats === undefined) {
    windows.set(windowStart, { count: 1, min: value, max: value, sum: value });
    return;
  }
  stats.count += 1;
  stats.min = Math.min(stats.min, value);
  stats.max = Math.max(stats.max, value);
  stats.sum += value;
}

/** A reading exactly at the cutoff is still accepted, so its `seq` must be kept. */
function forgetSeqsBefore(recentSeqs: Map<number, number>, cutoff: number): void {
  for (const [seq, ts] of recentSeqs) {
    if (ts < cutoff) recentSeqs.delete(seq);
  }
}

/** Remove and return the windows that end at or before the cutoff. */
function closeWindows(
  deviceId: string,
  windows: Map<number, WindowStats>,
  cutoff: number,
  windowMs: number,
): WindowSummary[] {
  const closed: WindowSummary[] = [];
  for (const [windowStart, stats] of windows) {
    if (windowStart + windowMs > cutoff) continue;
    closed.push(toSummary(deviceId, windowStart, stats));
    windows.delete(windowStart);
  }
  return closed;
}

function toSummary(deviceId: string, windowStart: number, stats: WindowStats): WindowSummary {
  return {
    deviceId,
    windowStart,
    count: stats.count,
    min: stats.min,
    max: stats.max,
    avg: stats.sum / stats.count,
  };
}
