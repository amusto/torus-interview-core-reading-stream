# Skipped and next steps

Tiers 1 and 2 are implemented. Tier 3 (p95) is deferred.

## Tier 3: p95

**Why I deferred it.** I wanted more time to choose a percentile method and understand its memory cost in streaming. An exact p95 needs every value in a window, while `createStream` keeps only a count, sum, min, and max.

**Batch (`summarize`).** I'd start with an exact nearest-rank p95: sort the accepted values for each device and window, then select the value at rank `ceil(0.95 × count)`. I'd test known results, small windows, and cases where a rejected reading would otherwise affect the percentile.

**Streaming (`createStream`).** I'd evaluate a fixed-size histogram over the configured `validRange`, which keeps memory per window constant. I'd compare its estimates against the exact batch p95 and document the tradeoff between accuracy and memory.

## Preferred next step

Treat the failed device as a detected anomaly or failure, and step through evaluation to determine severity and notification.

**The problem.** In `createStream`, only accepted readings move a device's cutoff, and sequence numbers are forgotten only when the cutoff moves. A device that sends nothing but invalid readings keeps every sequence number until it recovers. See [Streaming](STREAMING.md).

**The proposal.**

1. **Detect:** count invalid readings in a row for each device, and reset the count when one is accepted.
2. **Flag:** at a configured limit, such as 1,000 in a row, mark the device as faulty.
3. **Evaluate severity:** check how long it has been failing, whether it has recovered, and whether other devices are failing too. One failure suggests a bad sensor, while many at once suggest a network or software problem.
4. **Notify:** use the severity to decide who to tell and how urgently, or only log it.
5. **Free the memory:** replace its stored sequence numbers with one number, the highest seen so far.
6. **Recover:** accept only readings with a higher sequence number. The first one accepted clears the flag, but the saved number stays, so older resends are still dropped.

**Why I prefer it.** Endless invalid readings mean a device is broken, so someone should know about it. This limits the memory and raises that alert. It also covers a case `detectGaps` can't report: a device that fails and never comes back, because a gap needs an accepted reading on both sides.

| Option | Memory for a failed device | Effect on results |
|---|---|---|
| **Flag as an anomaly (preferred)** | Limited: up to the configured limit, then one number | May drop a new reading that arrives out of order during recovery. Never counts an old resend. |
| Store consecutive numbers as ranges | Small, but grows when numbers are missing | None |
| Cap the stored numbers and forget the oldest | Limited | May count an old resend as a new reading |

**Related experience.** I built a similar severity and notification workflow in an earlier proof of concept: it rates severity, chooses a channel, notifies, and escalates. It starts from readings outside a safe range, so detecting a failed device would be the new part.

**Why it isn't implemented.** It departs from the README's rules in that recovery case, so I'd agree on the behavior first. It also assumes that sequence numbers increase over time.

**To decide:**

- **The limit:** too low flags a brief glitch, and too high delays the alert.
- **Severity:** which durations and how many failing devices map to each level.
- **How to report it:** `push` returns only windows and its signature has to stay the same, so this needs a separate route, such as an optional callback.

## Other next steps

- **Make sequence cleanup cheaper.** `createStream` scans a device's recent sequence numbers each time its cutoff moves, which gets slower at high reading rates.
