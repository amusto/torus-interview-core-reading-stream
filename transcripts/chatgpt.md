# Torus take-home — ChatGPT transcript excerpt

Selected turns about the Tier 1 requirements, implementation approach, and verification. Unrelated conversation and portal activity are omitted. Code appears as proposed in the chat. This excerpt does not establish which code was committed or whether the tests passed.

## Tier 1 priorities

**Armando**

I'm about to start the exercise. Report back on the top key deliverables I should be focused on.

**ChatGPT**

**Aim to submit a tested Tier 1 implementation with a clear `NOTES.md`.** Torus explicitly says that’s a strong submission for the one-hour exercise.

1. **Implement `summarize`.** Process readings in arrival order. The first arrival claims its device’s sequence number even if it’s rejected. Only accepted readings advance that device’s lateness cutoff, and readings exactly at the cutoff are allowed. Return count, min, max, and average for each nonempty device/window, sorted by device ID and window start. Preserve the input and public API.
2. **Verify and commit.** Run `npm test` and `npm start` with the bundled sample. Make small commits with clear messages because Torus reviews the history.
3. **Document your decisions.** In `NOTES.md`, cover what you completed, what you skipped and why, your assumptions, and what you’d do next. If you use Claude Code, include any agent configuration you used and export and review the transcript before committing it. If you work without AI, say so in the notes.
4. **Submit to Liz.** Reserve the final **10–15 minutes** for verification and packaging. Reply with the repository URL and exact commit SHA. If the repo is private, invite `nullsync` as a collaborator. You told Liz you’d submit by **end of day today, Friday, January 1**.

**If time remains after Tier 1 passes and your notes are drafted**, gap detection with tests is the next priority. Bounded-memory streaming and p95 can go in the next-steps section. [Torus exercise README](https://github.com/torusco/interview-core-reading-stream/blob/main/README.md)

## Purpose of the lateness cutoff

**Armando**

What's the purpose of having a cutoff?

**ChatGPT**

The cutoff lets you **tolerate normal delivery delays while limiting how far back a late reading can change a summary**. Sensor readings can arrive out of order because of network delays, buffering, or retries.

With Torus’s five-second allowance, if a device has accepted a reading measured at **12:00:10**, a reading measured at **12:00:07** can still count. One measured at **12:00:04** is too late. Each device advances independently, so a fast device can’t make a slower device’s readings late.

In **Tier 1**, the cutoff determines which readings count. In **Tier 2**, it also tells you when a window is final: once the cutoff reaches the end of that window, no future accepted reading can belong to it, so the stream can emit the summary and release the aggregate state for that window.

## Preserving the input and public API

**Armando**

In section 1, implement summarize, you mention Preserve the input and public API
Expand on your understanding of this.

**ChatGPT**

For Tier 1, **preserving the input** means `summarize` treats the array and each `Reading` object as read-only. Walk the array in arrival order without sorting it in place, removing entries, or editing fields like `ts` or `value`. “Drop” means exclude a reading from the calculation. You can still sort the **new summaries** before returning them.

**Preserving the public API** means Torus’s tests can import and call the function exactly as they do today.

```ts
import { summarize } from './src/index.ts';

const summaries = summarize(readings, config);
```

Keep the named export and the existing signature, `summarize(readings: Reading[], config: Config): WindowSummary[]`. Preserve the output fields (`deviceId`, `windowStart`, `count`, `min`, `max`, and `avg`) and the specified sort order. Internally, you’re free to use maps, sets, or accumulators to track acceptance and build the results.

For our checklist, that gives us two concrete review checks: **the caller’s readings are unchanged after the call**, and **the existing import and call return the expected summaries without changes to the caller**.

## Proposed implementation

**Armando**

Review the summarized file and provide me your solution. 

src/summarize.ts

**ChatGPT**

The Torus starter’s `src/summarize.ts` is a stub. Here’s my Tier 1 implementation. It keeps the existing signature and processes readings in arrival order without changing the input.

```ts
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

export function summarize(
  readings: Reading[],
  config: Config,
): WindowSummary[] {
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
```

The key detail is the order of the state updates. **Record `seq` before rejecting invalid or late readings, and update `newestAcceptedTs` only after the reading passes all checks.** The strict `<` comparison accepts a reading exactly at the cutoff. The final sort operates on the newly created summaries.

I checked this against the starter contract and reviewed the supplied test cases. Test execution is still pending. The two checks to run are `npm test` for the contract and `npm start` for the bundled sample.
