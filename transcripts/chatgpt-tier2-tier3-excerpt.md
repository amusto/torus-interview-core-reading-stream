## Tier 2 and Tier 3 — ChatGPT transcript excerpts

Selected passages from the Torus discussion. Some parts of the original replies are omitted.

### Tier 2 streaming

**Armando**

I'm reviewing the details in Tier 2: gaps in streaming. 
Expand on the streaming details and report back on your understanding.

**ChatGPT (excerpt)**

Tier 2 has two independent tasks: **detect gaps between accepted readings** and **build an incremental version of `summarize`**. The streaming task is about when you can safely emit each summary and how much state you need to keep until then.

Across all calls, each window must come out **exactly once**. The summaries must match batch `summarize` for the same inputs, with averages within `1e-9`. Torus allows any order for windows returned by an individual call, so a comparison test can collect and sort the streaming results before comparing them with the batch output.

**Aggregation is compact.** Each open window only needs count, sum, min, and max. The harder state is deduplication: an invalid first arrival still claims its sequence number, even if a later resend carries a valid value. Under Torus’s same-timestamp resend rule, you can forget a sequence once its timestamp is **strictly older** than the device’s cutoff, because any resend would also be too late.

That eviction rule alone doesn’t prove a fixed memory bound. The README doesn’t specify a maximum number of distinct readings inside the lateness interval, and invalid readings can claim sequence numbers without advancing the cutoff. I’d document any assumptions needed for the bound, including what limits the number of devices and retained sequence entries.

### Average tolerance

**Armando**

Explain, with averages within `1e-9`

**ChatGPT (excerpt)**

**“Averages within `1e-9`” means the streaming average and the Tier 1 batch average may differ by at most `0.000000001` for the same device and window.** It’s an absolute tolerance.

```ts
Math.abs(streamAvg - batchAvg) <= 1e-9
```

This allows for tiny floating-point differences that can arise when values are added in a different order. **Compare the raw `avg` values returned by the functions.** The CLI rounds averages to two decimal places for display, which would hide differences at this scale.

### Tier 3 p95

**Armando**

Expand on p95.

**ChatGPT (excerpt)**

**p95 is the 95th percentile of the accepted readings for one device in one time window.** It answers: *What reading value was at or above roughly 95% of the readings?* If a device’s p95 is 82°C, roughly 95% of its accepted readings in that window were 82°C or lower.

The simplest exact method for the exercise is **nearest rank**:

1. Sort the accepted values in ascending order.
2. Compute the one-based rank `Math.ceil(0.95 * count)`.
3. Return the value at that rank. In a zero-indexed array, that’s `sortedValues[rank - 1]`.

### Suggested notes on deferring p95

**Armando**

Want to add to our skipped and next section that I wanted to think about how to implement this correctly. Add these details on how we might approach it, explaining that I'd handle it next if I had more time.

**ChatGPT (excerpt)**

I deferred p95 because I wanted more time to choose a percentile method and understand its memory cost in streaming. With more time, I’d start with exact nearest-rank p95 for batch summaries. I’d sort the accepted values for each device and window, select the value at rank `ceil(0.95 × count)`, and test known results, small windows, and cases where rejected readings would otherwise affect the percentile.

For streaming, I’d evaluate a fixed-size histogram over the configured valid range. I’d compare its estimates against exact batch p95 and document the tradeoff between accuracy and memory.
