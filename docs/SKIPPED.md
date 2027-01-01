# Skipped and next steps

Tiers 1 and 2 are implemented. Tier 3 (p95) is deferred.

## Tier 3: p95

**Why I deferred it.** I wanted more time to choose a percentile method and understand its memory cost in streaming. An exact p95 needs every value in a window, while `createStream` keeps only a count, sum, min, and max.

**Batch (`summarize`).** I'd start with an exact nearest-rank p95: sort the accepted values for each device and window, then select the value at rank `ceil(0.95 × count)`. I'd test known results, small windows, and cases where a rejected reading would otherwise affect the percentile.

**Streaming (`createStream`).** I'd evaluate a fixed-size histogram over the configured `validRange`, which keeps memory per window constant. I'd compare its estimates against the exact batch p95 and document the tradeoff between accuracy and memory.

## Other next steps

- **Limit memory for a failed sensor.** A device that sends only invalid readings keeps every sequence number. Storing consecutive numbers as ranges would reduce this. See [Streaming](STREAMING.md).
- **Make sequence cleanup cheaper.** `createStream` scans a device's recent sequence numbers each time its cutoff moves, which gets slower at high reading rates.
