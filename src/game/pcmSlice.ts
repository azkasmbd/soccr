/**
 * Pure Int16LE (24kHz mono) PCM silence-valley detector & exact-count slicer.
 * Used on both the Express server (/api/commentary/tts-pack) and client cache
 * so batched TTS clips slice into crisp 0ms-dead-air individual buffers.
 */

interface QuietGap {
  midSample: number;
  startSample: number;
  endSample: number;
  durSamples: number;
  score: number;
}

function windowRmsInt16(bytes: Uint8Array, startSample: number, count: number): number {
  const totalSamples = Math.floor(bytes.byteLength / 2);
  const end = Math.min(totalSamples, startSample + count);
  if (end <= startSample) return 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, totalSamples * 2);
  let sumSq = 0;
  for (let i = startSample; i < end; i++) {
    const s = view.getInt16(i * 2, true) / 32768;
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / (end - startSample));
}

export function trimSilenceInt16(
  bytes: Uint8Array,
  sampleRate = 24000,
  threshold = 0.011,
): Uint8Array {
  const totalSamples = Math.floor(bytes.byteLength / 2);
  if (totalSamples === 0) return new Uint8Array(0);
  const step = Math.max(48, Math.floor(sampleRate * 0.01));
  const padSamples = Math.floor(sampleRate * 0.022);

  let firstActive = -1;
  for (let s = 0; s < totalSamples; s += step) {
    if (windowRmsInt16(bytes, s, step) >= threshold) {
      firstActive = s;
      break;
    }
  }
  const start = firstActive < 0 ? 0 : Math.max(0, firstActive - padSamples);

  let lastActive = totalSamples;
  if (firstActive >= 0) {
    for (let s = totalSamples - step; s >= firstActive; s -= step) {
      if (windowRmsInt16(bytes, s, step) >= threshold) {
        lastActive = Math.min(totalSamples, s + step);
        break;
      }
    }
  }
  const end = firstActive < 0 ? totalSamples : Math.min(totalSamples, lastActive + padSamples);

  const out = bytes.slice(start * 2, end * 2);
  const outSamples = Math.floor(out.byteLength / 2);
  if (outSamples > 32) {
    const view = new DataView(out.buffer, out.byteOffset, outSamples * 2);
    const fadeIn = Math.min(Math.floor(outSamples * 0.25), Math.floor(sampleRate * 0.005));
    const fadeOut = Math.min(Math.floor(outSamples * 0.25), Math.floor(sampleRate * 0.007));
    for (let i = 0; i < fadeIn; i++) {
      const g = i / Math.max(1, fadeIn);
      view.setInt16(i * 2, Math.round(view.getInt16(i * 2, true) * g), true);
    }
    for (let i = 0; i < fadeOut; i++) {
      const idx = outSamples - 1 - i;
      const g = i / Math.max(1, fadeOut);
      view.setInt16(idx * 2, Math.round(view.getInt16(idx * 2, true) * g), true);
    }
  }
  return out;
}

function findQuietGaps(
  bytes: Uint8Array,
  sampleRate: number,
  threshold: number,
  minGapMs: number,
): QuietGap[] {
  const totalSamples = Math.floor(bytes.byteLength / 2);
  const win = Math.max(64, Math.floor(sampleRate * 0.015));
  const minGapSamples = Math.floor((sampleRate * minGapMs) / 1000);

  const gaps: QuietGap[] = [];
  let quietStart = -1;
  let rmsAccum = 0;
  let rmsCount = 0;

  for (let s = 0; s + win <= totalSamples; s += win) {
    const r = windowRmsInt16(bytes, s, win);
    if (r < threshold) {
      if (quietStart < 0) {
        quietStart = s;
        rmsAccum = 0;
        rmsCount = 0;
      }
      rmsAccum += r;
      rmsCount += 1;
    } else if (quietStart >= 0) {
      const dur = s - quietStart;
      // Ignore leading/trailing outer silence (only split inside speech)
      if (quietStart > win * 2 && s < totalSamples - win * 2 && dur >= minGapSamples) {
        const avgRms = rmsAccum / Math.max(1, rmsCount);
        const durMs = (dur / sampleRate) * 1000;
        gaps.push({
          startSample: quietStart,
          endSample: s,
          midSample: Math.floor((quietStart + s) / 2),
          durSamples: dur,
          score: durMs - avgRms * 3500,
        });
      }
      quietStart = -1;
    }
  }

  return gaps;
}

export function slicePcmIntoClips(
  rawBytes: Uint8Array,
  expectedCount: number,
  sampleRate = 24000,
): Uint8Array[] {
  const evenLen = rawBytes.byteLength & ~1;
  if (expectedCount <= 0) return [];
  if (evenLen === 0) return Array.from({ length: expectedCount }, () => new Uint8Array(0));
  const bytes = rawBytes.subarray(0, evenLen);

  if (expectedCount === 1) {
    return [trimSilenceInt16(bytes, sampleRate)];
  }

  const totalSamples = evenLen / 2;
  const neededSplits = expectedCount - 1;
  const minSegmentSamples = Math.floor(sampleRate * 0.19);

  const passes: Array<{ threshold: number; minGapMs: number }> = [
    { threshold: 0.016, minGapMs: 220 },
    { threshold: 0.022, minGapMs: 130 },
    { threshold: 0.03, minGapMs: 75 },
  ];

  let chosenSplits: number[] = [];

  for (const pass of passes) {
    const gaps = findQuietGaps(bytes, sampleRate, pass.threshold, pass.minGapMs);
    gaps.sort((a, b) => b.score - a.score);

    const picks: number[] = [];
    for (const g of gaps) {
      if (picks.length >= neededSplits) break;
      if (g.midSample < minSegmentSamples || totalSamples - g.midSample < minSegmentSamples) continue;
      let tooClose = false;
      for (const p of picks) {
        if (Math.abs(p - g.midSample) < minSegmentSamples) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) picks.push(g.midSample);
    }

    if (picks.length === neededSplits) {
      chosenSplits = picks.sort((a, b) => a - b);
      break;
    }
    if (picks.length > chosenSplits.length) {
      chosenSplits = picks.sort((a, b) => a - b);
    }
  }

  // Emergency uniform fill ONLY if a generated stream had fewer pauses than expected
  while (chosenSplits.length < neededSplits) {
    const bounds = [0, ...chosenSplits, totalSamples];
    let widestIdx = 0;
    let widestSpan = -1;
    for (let i = 0; i < bounds.length - 1; i++) {
      const span = bounds[i + 1] - bounds[i];
      if (span > widestSpan) {
        widestSpan = span;
        widestIdx = i;
      }
    }
    chosenSplits.push(Math.floor((bounds[widestIdx] + bounds[widestIdx + 1]) / 2));
    chosenSplits.sort((a, b) => a - b);
  }

  const cuts = [0, ...chosenSplits.slice(0, neededSplits), totalSamples];
  const clips: Uint8Array[] = [];
  for (let i = 0; i < expectedCount; i++) {
    const seg = bytes.subarray(cuts[i] * 2, cuts[i + 1] * 2);
    clips.push(trimSilenceInt16(seg, sampleRate));
  }
  return clips;
}
