import type { Config, Reading } from './types.ts';

/** The parts of an accepted reading that callers need. Its value is always a valid number. */
export type AcceptedReading = { ts: number; value: number };

/**
 * Apply the README's rules to `readings` (given in arrival order) and return
 * each device's accepted readings, still in arrival order.
 */
export function acceptedByDevice(readings: Reading[], config: Config): Map<string, AcceptedReading[]> {
  const { maxLatenessMs, validRange } = config;
  const devices = new Map<string, { seenSeqs: Set<number>; newestTs: number; accepted: AcceptedReading[] }>();

  for (const { deviceId, ts, seq, value } of readings) {
    let device = devices.get(deviceId);
    if (device === undefined) {
      device = { seenSeqs: new Set(), newestTs: Number.NEGATIVE_INFINITY, accepted: [] };
      devices.set(deviceId, device);
    }

    if (device.seenSeqs.has(seq)) continue;
    // The first arrival claims its sequence number even if rejected.
    device.seenSeqs.add(seq);

    if (value === null || !Number.isFinite(value)) continue;
    if (value < validRange.min || value > validRange.max) continue;
    if (ts < device.newestTs - maxLatenessMs) continue;

    device.newestTs = Math.max(device.newestTs, ts);
    device.accepted.push({ ts, value });
  }

  return new Map([...devices].map(([deviceId, { accepted }]) => [deviceId, accepted]));
}
