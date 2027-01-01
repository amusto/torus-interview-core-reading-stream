import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectGaps, type Config, type Reading } from '../src/index.ts';

const config: Config = {
  windowMs: 60_000,
  maxLatenessMs: 5_000,
  gapMs: 10_000,
  validRange: { min: -40, max: 125 },
};

let nextSeq = 1_000;
const r = (deviceId: string, ts: number, value: number | null = 1, seq = nextSeq++): Reading => ({ deviceId, ts, seq, value });

describe('detectGaps', () => {
  test('no readings, or one reading, gives no gaps', () => {
    assert.deepEqual(detectGaps([], config), []);
    assert.deepEqual(detectGaps([r('a', 1_000)], config), []);
  });

  test('reports a gap longer than gapMs, but not one of exactly gapMs', () => {
    assert.deepEqual(detectGaps([r('a', 0), r('a', 10_000)], config), []);
    assert.deepEqual(detectGaps([r('a', 0), r('a', 10_001)], config), [{ deviceId: 'a', start: 0, end: 10_001 }]);
  });

  test('compares readings in ts order, not arrival order', () => {
    // 8 000 arrives last but sits between the other two, so there is no gap.
    assert.deepEqual(detectGaps([r('a', 0), r('a', 12_000), r('a', 8_000)], config), []);
  });

  test('dropped readings do not fill a gap', () => {
    const readings = [
      r('a', 0, 1, 1),
      r('a', 9_000, null, 2), // invalid
      r('a', 9_000, 5, 2), // valid resend of it, still a duplicate
      r('a', 20_000, 1, 3),
      r('a', 10_000, 1, 4), // too late
    ];
    assert.deepEqual(detectGaps(readings, config), [{ deviceId: 'a', start: 0, end: 20_000 }]);
  });

  test('keeps devices separate and sorts by deviceId, then start', () => {
    const readings = [r('a', 0), r('B', 5_000), r('a', 20_000), r('B', 30_000), r('a', 50_000)];
    assert.deepEqual(detectGaps(readings, config), [
      { deviceId: 'B', start: 5_000, end: 30_000 },
      { deviceId: 'a', start: 0, end: 20_000 },
      { deviceId: 'a', start: 20_000, end: 50_000 },
    ]);
  });

  test('finds the one silence per device in the sample data', () => {
    const readings: Reading[] = JSON.parse(readFileSync(new URL('../data/sample.json', import.meta.url), 'utf8'));
    assert.deepEqual(
      detectGaps(readings, config).map((gap) => [gap.deviceId, gap.end - gap.start]),
      [
        ['dev-01', 23_960],
        ['dev-02', 26_944],
        ['dev-03', 19_071],
      ],
    );
  });
});
