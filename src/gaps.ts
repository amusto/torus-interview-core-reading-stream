import { acceptedByDevice } from './accept.ts';
import type { Config, Gap, Reading } from './types.ts';

/**
 * Tier 2. Report every gap in each device's accepted readings.
 * See "Tier 2" in the README.
 */
export function detectGaps(readings: Reading[], config: Config): Gap[] {
  const byDevice = acceptedByDevice(readings, config);
  const gaps: Gap[] = [];

  // The default sort is plain string comparison, as the README asks.
  for (const deviceId of [...byDevice.keys()].sort()) {
    const times = byDevice.get(deviceId)!.map((reading) => reading.ts).sort((a, b) => a - b);

    for (let i = 1; i < times.length; i++) {
      const start = times[i - 1];
      const end = times[i];
      if (end - start > config.gapMs) gaps.push({ deviceId, start, end });
    }
  }

  return gaps;
}
