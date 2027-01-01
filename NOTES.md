# Torus working notes

Tiers 1 and 2 are complete, and Tier 3 (p95) is deferred. The plan below is my original Tier 1 plan.

## My Tier 1 implementation plan

I’ll focus Tier 1 on implementing `summarize` and use the supplied tests to guide the expected results. I’ll process readings in arrival order, apply the validity, duplicate, and per-device lateness rules, then return one summary per device and nonempty time window with count, minimum, maximum, and average.

I’ll preserve the input and the existing API, check the README for rules the tests may not cover, and run `npm start` to verify the output against the bundled sample.

## Tier 1 deliverable — preserve the input and public API

- **Input.** Process the array in arrival order. Leave the array order, length, and each reading's fields intact. Dropping a reading means excluding it from the calculation. Sort the newly produced summaries.
- **Public API.** Keep the named `summarize` export from `src/index.ts` and the existing signature, `summarize(readings: Reading[], config: Config): WindowSummary[]`. Return the existing fields (`deviceId`, `windowStart`, `count`, `min`, `max`, and `avg`) ordered by device ID and then window start.
- **Review.** Verify that the input array and its readings are unchanged after the call and that existing callers can import and call `summarize` as before.

---

## AI use

- **ChatGPT:** I used it to review the exercise requirements and draft the original `summarize.ts`, which I committed with only formatting changes. I also used it to understand the streaming requirements and draft the p95 deferral in `docs/SKIPPED.md`.
- **Claude Code, Tier 1:** I used it mainly as a reviewer. It checked `summarize` against an independent reference implementation (520 generated and random datasets, no mismatches) and proposed four tests for rules the supplied suite misses, each confirmed by introducing a matching bug.
- **Claude Code, Tier 2:** It wrote `createStream`, `detectGaps`, the tests for both, and the shared rules in `src/accept.ts`, and changed `summarize` to use them. I reviewed its proposals and code before it committed them.

Claude Code also drafted the documents in `docs/` and parts of this file, and made the commits at my direction (see the `Co-Authored-By` lines).

I directed each change and decided what to include. Session transcripts are in `transcripts/`.


---

## Before submitting to Torus

- [x] Confirm the Tier 1 implementation meets the exercise contract.
- [x] Verify tests, sample output, and commit history.
- [x] Review these working notes and incorporate relevant decisions into the submission's `NOTES.md`. Check the AI transcript and configuration if applicable.
- [x] Verify the repository URL, exact commit SHA, and reviewer access before replying to Liz.

---

## Development dependency

I added `@types/node` as a development dependency to give VS Code’s TypeScript checker type declarations for built-in Node.js modules such as `node:url`. This resolves the editor warnings and adds no runtime dependency.


I added a `dev` script to `package.json` (`node --watch src/cli.ts`) for my local development. `npm run dev` reruns the CLI against the sample data whenever a source file changes. It uses Node's built-in watch mode, so it adds no dependency, and the existing `test`, `start`, and `generate` scripts are unchanged.

---

## Comments, Assumptions, and Details

### Why each device has a lateness cutoff

The cutoff allows for ordinary out-of-order delivery while limiting how far back a late reading can change a summary. For each device, subtract the configured maximum lateness from the newest measurement timestamp already accepted. A reading exactly at the cutoff remains eligible. A reading older than the cutoff is dropped. Only accepted readings can advance the cutoff, and a reading from one device never advances another device's cutoff.

With five seconds of allowed lateness, a device whose newest accepted timestamp is 12:00:10 has a cutoff of 12:00:05. A reading measured at 12:00:07 can still count if it passes the other checks. One measured at 12:00:04 is too late.

In Tier 1, the cutoff determines which readings count. In Tier 2, a window can be emitted once its device's cutoff reaches the end of the window. No future accepted reading can belong to that window, so its aggregate state can be released.

### How gaps are detected

`detectGaps` applies the acceptance rules in arrival order, then sorts each device's accepted timestamps and compares neighbors. The order matters, because lateness depends on when readings arrive.

- A gap must be longer than `gapMs`. Exactly `gapMs` isn't a gap.
- Dropped readings don't fill a gap, so a device sending only invalid values counts as silent.
- Silence before a device's first accepted reading or after its last isn't reported, because a gap needs a reading on both sides.

It shares its acceptance rules with `summarize` through `acceptedByDevice` in `src/accept.ts`.

### Floating-point rounding in averages
Floating-point rounding in averages `avg` is calculated as `sum / count` using standard JavaScript numbers, so rounding can put it very slightly outside the window's `min` and `max`. For example, three readings of `0.1` average to `0.10000000000000002`, just above the `max` of `0.1`. I left this as is because the difference is negligible for sensor data and the README doesn't require exact averages.

---

## How I tested

- **Handwritten tests** cover each rule and its exact boundaries.
- **Generated data** (`scripts/generate.ts`) checks that `createStream` matches `summarize` across 20 seeds and 3 configs, and that its memory doesn't grow over 1,000 minutes.
- **A one-off run outside the test suite** processed 1.8 million generated readings. Streaming matched `summarize`, and each function took under 2 seconds on my laptop.

To try a larger dataset:

```sh
node scripts/generate.ts --seed 7 --devices 50 --minutes 60 > data/big.json
node src/cli.ts data/big.json
```

The CLI runs `summarize` only. Generated files in `data/` are ignored by Git.

---

## References

- [Deep dive](docs/DEEPDIVE.md): why a device's lateness cutoff never moves back, where the rule is applied, and a test that protects it.
- [Streaming](docs/STREAMING.md): when `createStream` closes a window, what bounds its memory, and the known limit.
- [Questions](docs/QUESTIONS.md): whether the lateness limit should change, change while running, or be set in the environment.
- [Skipped and next steps](docs/SKIPPED.md): why I deferred Tier 3 (p95), how I'd approach it, and my preferred next step: treat the failed device as a detected anomaly or failure, and step through evaluation to determine severity and notification.
