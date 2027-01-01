# Streaming: window closing and memory bound

How `createStream` (`src/stream.ts`) decides when a window is final, and what limits the state it keeps.

Each device has a cutoff, `newestAcceptedTs - maxLatenessMs`. Only accepted readings move it, and it never moves back. Any reading with a `ts` older than the cutoff is dropped as too late.

## When a window is final

A window is final once `windowStart + windowMs <= cutoff`. For a window covering 12:00:00 up to, but excluding, 12:01:00, with 5 seconds of allowed lateness:

| Newest accepted `ts` | Cutoff | Window |
|---|---|---|
| 12:01:04 | 12:00:59 | Open: a reading at 12:00:59 would still be accepted |
| 12:01:05 | 12:01:00 | Final: that `push` returns it and releases its state |

Cutoffs are per device, so a device that goes quiet keeps its windows open until `end()`.

## Memory bound

State per device:

- **Open windows:** each stores a count, sum, min, and max. At most `ceil(maxLatenessMs / windowMs) + 1` are open at once, which is 2 with the defaults.
- **Recent sequence numbers:** each is stored with its `ts` and forgotten once that `ts` is strictly older than the cutoff. A resend has the same `ts` as the original, so it would be dropped as too late anyway.

**Assumptions.** The number of devices and each device's reading rate are limited. Memory then depends on those and on `maxLatenessMs`, not on how long the stream runs.

**Known limit.** A device that sends only invalid readings, such as one with a failed sensor, never moves its cutoff. It keeps every sequence number until it sends a valid reading. A hard cap would bound this, but could let an old resend through as a new reading.

## Measured

Peak entries stored (sequence numbers plus open windows) across 3 simulated devices (`scripts/generate.ts`, seed 1, default config):

| Stream length | Readings | Peak entries |
|---|---|---|
| 10 minutes | 1,776 | 24 |
| 100 minutes | 18,293 | 25 |
| 1,000 minutes | 183,535 | 25 |

The memory test in `test/stream.test.ts` runs these three streams and checks that the peak stays at or below 36, or 12 entries per device.
