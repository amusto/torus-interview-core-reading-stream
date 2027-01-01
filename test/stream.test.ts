import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../scripts/generate.ts';
import { createStream, summarize, type Config, type Reading, type WindowSummary } from '../src/index.ts';
import { createInspectableStream } from '../src/stream.ts';

const config: Config = {
  windowMs: 60_000,
  maxLatenessMs: 5_000,
  gapMs: 10_000,
  validRange: { min: -40, max: 125 },
};

const r = (deviceId: string, ts: number, value: number | null, seq: number): Reading => ({ deviceId, ts, seq, value });

/** Push every reading, then end. Sorted like `summarize`, because order within a call is free. */
function runStream(readings: Reading[], config: Config): WindowSummary[] {
  const stream = createStream(config);
  const out = readings.flatMap((reading) => stream.push(reading));
  out.push(...stream.end());
  return out.sort((a, b) =>
    a.deviceId < b.deviceId ? -1 : a.deviceId > b.deviceId ? 1 : a.windowStart - b.windowStart,
  );
}

describe('createStream', () => {
  test('returns a window as soon as the cutoff reaches its end, and not before', () => {
    const stream = createStream(config);
    assert.deepEqual(stream.push(r('a', 1_000, 1, 1)), []);
    // Cutoff 59 999: a reading at 59 999 could still be accepted.
    assert.deepEqual(stream.push(r('a', 64_999, 2, 2)), []);
    // Cutoff 60 000: nothing in the first window can be accepted any more.
    assert.deepEqual(stream.push(r('a', 65_000, 3, 3)), [
      { deviceId: 'a', windowStart: 0, count: 1, min: 1, max: 1, avg: 1 },
    ]);
  });

  test('an invalid reading does not close a window', () => {
    const stream = createStream(config);
    stream.push(r('a', 1_000, 1, 1));
    assert.deepEqual(stream.push(r('a', 500_000, null, 2)), []);
  });

  test('a quiet device keeps its window open until end', () => {
    const stream = createStream(config);
    stream.push(r('quiet', 1_000, 1, 1));
    assert.deepEqual(stream.push(r('busy', 500_000, 2, 1)), []);
    assert.deepEqual(
      stream.end().map((w) => w.deviceId).sort(),
      ['busy', 'quiet'],
    );
  });

  test('a late reading does not reopen a window that was already returned', () => {
    const stream = createStream(config);
    stream.push(r('a', 1_000, 1, 1));
    assert.equal(stream.push(r('a', 65_000, 2, 2)).length, 1);
    assert.deepEqual(stream.push(r('a', 59_999, 3, 3)), []);
    assert.deepEqual(
      stream.end().map((w) => w.windowStart),
      [60_000],
    );
  });

  test('drops a valid resend of an invalid reading', () => {
    const out = runStream([r('a', 1_000, null, 1), r('a', 1_000, 5, 1), r('a', 2_000, 3, 2)], config);
    assert.deepEqual(out, [{ deviceId: 'a', windowStart: 0, count: 1, min: 3, max: 3, avg: 3 }]);
  });

  test('still recognizes a resend exactly at the cutoff', () => {
    // The cutoff is 5 000, so the resend is not too late. Only its seq can rule it out.
    const out = runStream([r('a', 5_000, 1, 1), r('a', 10_000, 3, 2), r('a', 5_000, 50, 1)], config);
    assert.deepEqual(out, [{ deviceId: 'a', windowStart: 0, count: 2, min: 1, max: 3, avg: 2 }]);
  });

  test('returns the same windows as summarize, each exactly once', () => {
    const configs: Config[] = [
      config,
      { ...config, maxLatenessMs: 0 },
      { ...config, windowMs: 2_000, maxLatenessMs: 9_000 }, // several windows open at once
    ];
    for (let seed = 1; seed <= 20; seed++) {
      const readings = generate({ seed, devices: 3, minutes: 5 });
      for (const c of configs) {
        const actual = runStream(readings, c);
        const expected = summarize(readings, c);
        const label = `seed ${seed}, windowMs ${c.windowMs}, maxLatenessMs ${c.maxLatenessMs}`;
        // Comparing lengths and every position also catches a window returned twice.
        assert.equal(actual.length, expected.length, label);
        actual.forEach(({ avg, ...rest }, i) => {
          const { avg: expectedAvg, ...expectedRest } = expected[i];
          assert.deepEqual(rest, expectedRest, label);
          assert.ok(Math.abs(avg - expectedAvg) <= 1e-9, label);
        });
      }
    }
  });

  test('stored state does not grow with the length of the stream', () => {
    const peakState = (minutes: number): number => {
      const stream = createInspectableStream(config);
      let peak = 0;
      for (const reading of generate({ seed: 1, devices: 3, minutes })) {
        stream.push(reading);
        peak = Math.max(peak, stream.stateSize());
      }
      return peak;
    };
    // About one reading a second and 5 s of lateness: a handful of seqs and at most 2 windows per device.
    const limit = 3 * 12;
    for (const minutes of [10, 100, 1_000]) {
      const peak = peakState(minutes);
      assert.ok(peak <= limit, `${minutes} minutes: peak ${peak}, limit ${limit}`);
    }
  });
});
