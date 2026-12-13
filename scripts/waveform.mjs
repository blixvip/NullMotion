export function createPeakAccumulator(windowSize) {
  const peaks = [];
  let peak = 0;
  let count = 0;
  let carry = Buffer.alloc(0);

  return {
    push(chunk) {
      const data = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const usable = data.length - (data.length % 2);
      for (let offset = 0; offset < usable; offset += 2) {
        peak = Math.max(peak, Math.abs(data.readInt16LE(offset)));
        if (++count === windowSize) {
          peaks.push(peak);
          peak = 0;
          count = 0;
        }
      }
      carry = data.subarray(usable);
    },
    finish() {
      if (count > 0) {
        peaks.push(peak);
        peak = 0;
        count = 0;
      }
      return peaks;
    },
  };
}

export function peaksFromSamples(int16Chunks, windowSize) {
  const acc = createPeakAccumulator(windowSize);
  for (const chunk of int16Chunks) {
    acc.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength));
  }
  return acc.finish();
}

export function normalizePeaks(peaks) {
  let max = 1;
  for (let i = 0; i < peaks.length; i++) {
    if (peaks[i] > max) max = peaks[i];
  }
  return peaks.map(value => Math.round((value / max) * 100));
}
