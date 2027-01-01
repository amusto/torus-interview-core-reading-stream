# Deep dive

## The lateness cutoff never moves back

A device's lateness cutoff only ever moves forward, even when an older reading is accepted.

### The rule

The README says to drop a reading if its `ts` is more than `maxLatenessMs` behind the **newest** `ts` already accepted for the same device. Newest means the highest timestamp, not the most recently accepted one. Those differ when readings arrive out of order.

### The code

In `summarize` (`src/summarize.ts`):

```ts
if (ts < device.newestAcceptedTs - maxLatenessMs) continue;
device.newestAcceptedTs = Math.max(device.newestAcceptedTs, ts);
```

`Math.max` stops the cutoff from moving back. The easy mistake is:

```ts
device.newestAcceptedTs = ts; // wrong: an older accepted reading lowers the cutoff
```

### Walkthrough

With `maxLatenessMs` at 5,000, three readings arrive for one device:

| Arrives (`ts`) | Value | Correct: cutoff before → result | With the mistake: cutoff before → result |
|---|---|---|---|
| 10,000 | 1 | none → accepted | none → accepted |
| 6,000 | 3 | 5,000 → accepted | 5,000 → accepted |
| 4,000 | 100 | **5,000 → dropped** | **1,000 → accepted** |

After the second reading, the correct version keeps the newest timestamp at 10,000. The mistaken version lowers it to 6,000, which moves the cutoff to 1,000 and lets the third reading in.

| | count | min | max | avg |
|---|---|---|---|---|
| Correct | 2 | 1 | 3 | 2 |
| With the mistake | 3 | 1 | 100 | about 34.67 |

### The gap in the supplied tests

All 14 supplied tests still pass with the mistake in place. The closest one sends 10,000, then 6,000, then 5,000. The last reading is exactly at the correct cutoff, so both versions accept it. Another sends 10,000 and then 4,999, but has no accepted late reading in between to pull the cutoff back.

### A test that catches it

```ts
test('an accepted late reading does not move the newest timestamp back', () => {
  // 6 000 is accepted, but 10 000 is still the newest, so the cutoff stays at 5 000.
  const out = summarize([r('a', 10_000, 1), r('a', 6_000, 3), r('a', 4_000, 100)], config);
  assert.deepEqual(out, [{ deviceId: 'a', windowStart: 0, count: 2, min: 1, max: 3, avg: 2 }]);
});
```

The value `100` is within the valid range, so lateness is the only reason to drop it. It also visibly skews the result if it gets through.

This test belongs in `test/summarize.test.ts`, right after `drops a reading more than maxLatenessMs behind the newest for its device`, since it extends that case.

### Why it matters for streaming

In Tier 2, a window is emitted once its device's cutoff reaches the end of the window. If the cutoff could move back, a reading could be accepted into a window that had already been emitted, giving a wrong or duplicate result. A cutoff that never moves back makes it safe to close windows. It also makes it safe to forget old sequence numbers: a resend has the same `ts` as the original, so once that `ts` is behind the cutoff, the resend would be dropped as late anyway.
