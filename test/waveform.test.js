import test from 'node:test';
import assert from 'node:assert/strict';
import { peaksFromSamples, normalizePeaks } from '../scripts/waveform.mjs';

test('peaksFromSamples flushes the final partial window', () => {
  const samples = new Int16Array(250);
  samples[50] = 100;
  samples[150] = -400;
  samples[249] = 250;

  const peaks = peaksFromSamples([samples.subarray(0, 120), samples.subarray(120)], 100);
  assert.deepEqual(peaks, [100, 400, 250]);
});

test('normalizePeaks handles large peak arrays without call stack overflow', () => {
  const peaks = new Array(200_000).fill(50);
  peaks[199_999] = 100;

  const normalized = normalizePeaks(peaks);
  assert.equal(normalized.length, 200_000);
  assert.equal(normalized[0], 50);
  assert.equal(normalized[199_999], 100);
});
