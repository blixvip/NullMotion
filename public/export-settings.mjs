// Export settings normalization, bitrate/codec selection, and WebCodecs fallback chain.

export const EXPORT_WIDTHS = [1280, 1920, 3840];
export const EXPORT_FRAMERATES = [30, 60];
export const EXPORT_QUALITIES = ['standard', 'high'];

export const DEFAULT_EXPORT_SETTINGS = Object.freeze({
  width: 1920,
  framerate: 30,
  quality: 'high',
});

// Base H.264 bitrates at 30 fps (bps); 60 fps scales by 1.4x.
const BASE_BITRATES = {
  1280: { standard: 8e6, high: 14e6 },
  1920: { standard: 14e6, high: 24e6 },
  3840: { standard: 35e6, high: 55e6 },
};

export function normalizeExportSettings(raw = {}) {
  const width = EXPORT_WIDTHS.includes(Number(raw.width)) ? Number(raw.width) : DEFAULT_EXPORT_SETTINGS.width;
  const framerate = EXPORT_FRAMERATES.includes(Number(raw.framerate)) ? Number(raw.framerate) : DEFAULT_EXPORT_SETTINGS.framerate;
  const quality = EXPORT_QUALITIES.includes(raw.quality) ? raw.quality : DEFAULT_EXPORT_SETTINGS.quality;
  return { width, framerate, quality };
}

export function pickSourceFramerate(sourceFps) {
  return Number.isFinite(sourceFps) && sourceFps >= 45 ? 60 : 30;
}

export function exportBitrate(width, framerate, quality) {
  const table = BASE_BITRATES[width] || BASE_BITRATES[DEFAULT_EXPORT_SETTINGS.width];
  const base = table[quality] || table.high;
  if (framerate <= 30) return base;
  return Math.round((base * 1.4) / 1e6) * 1e6;
}

export function exportCodec(width, height, framerate) {
  // High Profile Level 5.1 caps at ~4K@30fps (983,040 macroblocks/s); use Level 5.2 above that.
  const macroblocksPerSecond = Math.ceil(width / 16) * Math.ceil(height / 16) * framerate;
  return macroblocksPerSecond > 983040 ? 'avc1.640034' : 'avc1.640033';
}

export function buildVideoConfig(geometryForWidth, settings) {
  const normalized = normalizeExportSettings(settings);
  const geometry = geometryForWidth(normalized.width);
  const bitrate = exportBitrate(normalized.width, normalized.framerate, normalized.quality);
  const codec = exportCodec(geometry.width, geometry.height, normalized.framerate);
  return {
    settings: normalized,
    geometry,
    videoConfig: {
      codec,
      width: geometry.width,
      height: geometry.height,
      bitrate,
      framerate: normalized.framerate,
      latencyMode: 'quality',
      avc: { format: 'avc' },
    },
  };
}

/**
 * Returns an ordered, deduplicated fallback sequence starting with the requested settings.
 * Drops 4K 60fps -> 4K 30fps before stepping resolution down (3840 -> 1920 -> 1280),
 * and finally tries standard bitrate if high bitrate is rejected.
 */
export function exportFallbackCandidates(raw) {
  const requested = normalizeExportSettings(raw);
  const widths = EXPORT_WIDTHS.filter(w => w <= requested.width).reverse();
  const fpsOptions = requested.framerate === 60 ? [60, 30] : [30];
  const qualities = requested.quality === 'high' ? ['high', 'standard'] : ['standard'];

  const out = [];
  const seen = new Set();
  const push = (width, framerate, quality) => {
    const key = `${width}:${framerate}:${quality}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ width, framerate, quality });
  };

  for (const quality of qualities) {
    for (const width of widths) {
      for (const framerate of fpsOptions) {
        push(width, framerate, quality);
      }
    }
  }
  return out;
}

/**
 * Picks the first supported WebCodecs VideoEncoder configuration from the fallback ladder.
 * Returns null if every candidate is rejected.
 */
export async function resolveSupportedExportConfig(geometryForWidth, rawSettings, isConfigSupported) {
  const requested = normalizeExportSettings(rawSettings);
  const candidates = exportFallbackCandidates(requested);
  if (typeof isConfigSupported !== 'function') {
    return { ...buildVideoConfig(geometryForWidth, requested), fallback: false };
  }
  for (let i = 0; i < candidates.length; i++) {
    const built = buildVideoConfig(geometryForWidth, candidates[i]);
    try {
      const support = await isConfigSupported(built.videoConfig);
      if (support?.supported) {
        return { ...built, fallback: i > 0 };
      }
    } catch {
      // Try next fallback candidate if encoder throws on unsupported level/size.
    }
  }
  return null;
}
