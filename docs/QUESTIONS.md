# Questions

## Lateness rules

`maxLatenessMs` sets how far behind a device's newest accepted reading another reading can be and still count. It's passed in through `Config`, with a default of 5,000 ms in `src/config.ts`.

### Would the lateness rules ever need to change?

Yes, the limit could. It's a tradeoff: a higher value accepts more delayed readings, but windows close later and more state is kept. A fleet on an unreliable network may need a higher limit than one on a wired connection. Comparing how many readings are dropped as too late with how quickly results are needed would show whether 5 seconds is right.

### Could they ever need to change dynamically?

Possibly, for example during a network outage or for one group of devices. The batch functions take a config on each call, so they can already use a different value each time. `createStream` reads its config once, and changing it mid-stream needs care:

- **Lowering the limit** moves the cutoff forward. Windows close sooner, and more readings are dropped.
- **Raising the limit** would move the cutoff back. Windows already returned could be reopened, and forgotten sequence numbers could be accepted again. The cutoff would have to hold its position until the new limit catches up.

### Is there a use case for setting these values in the environment?

Yes, when each deployment needs its own value, such as a longer limit in production than in testing, without a code change. The environment would be read once at the entry point (`src/cli.ts`) and passed in through `Config`, so `summarize`, `createStream`, and `detectGaps` stay independent of it and easy to test.

The value would need to be checked at startup. An invalid number becomes `NaN`, which would silently turn off the lateness check.

Environment variables suit one value per deployment. Limits that vary by device, or change while running, would fit better in a configuration service or per-device settings.

For this exercise, the default in `src/config.ts` is enough.
