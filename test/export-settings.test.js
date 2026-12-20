import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DEFAULT_EXPORT_SETTINGS,
  exportBitrate,
  exportCodec,
  exportFallbackCandidates,
  normalizeExportSettings,
  pickSourceFramerate,
  resolveSupportedExportConfig,
} from '../public/export-settings.mjs';

const demoHtml = await readFile(new URL('../public/demo.html', import.meta.url), 'utf8');
const demoSource = await readFile(new URL('../public/demo.mjs', import.meta.url), 'utf8');

const fakeGeometry = width => ({ width, height: Math.round((width * 1080) / 1920 / 2) * 2 });

test('normalizeExportSettings keeps valid choices and falls back to defaults', () => {
  assert.deepEqual(normalizeExportSettings(), DEFAULT_EXPORT_SETTINGS);
  assert.deepEqual(normalizeExportSettings({ width: '3840', framerate: '60', quality: 'standard' }), {
    width: 3840,
    framerate: 60,
    quality: 'standard',
  });
  assert.deepEqual(normalizeExportSettings({ width: 999, framerate: 120, quality: 'ultra' }), DEFAULT_EXPORT_SETTINGS);
});

test('pickSourceFramerate selects 60 fps for high-framerate sources and 30 fps otherwise', () => {
  assert.equal(pickSourceFramerate(60), 60);
  assert.equal(pickSourceFramerate(59.94), 60);
  assert.equal(pickSourceFramerate(50), 60);
  assert.equal(pickSourceFramerate(30), 30);
  assert.equal(pickSourceFramerate(24), 30);
  assert.equal(pickSourceFramerate(undefined), 30);
  assert.equal(pickSourceFramerate(NaN), 30);
});

test('exportBitrate scales by width, quality, and frame rate while keeping default 24 Mbps', () => {
  assert.equal(exportBitrate(1920, 30, 'high'), 24e6);
  assert.ok(exportBitrate(1920, 30, 'standard') < exportBitrate(1920, 30, 'high'));
  assert.ok(exportBitrate(1280, 30, 'high') < exportBitrate(1920, 30, 'high'));
  assert.ok(exportBitrate(3840, 30, 'high') > exportBitrate(1920, 30, 'high'));
  assert.ok(exportBitrate(1920, 60, 'high') > exportBitrate(1920, 30, 'high'));
});

test('exportCodec bumps to H.264 level 5.2 for 4K 60fps and keeps 5.1 otherwise', () => {
  assert.equal(exportCodec(1920, 1080, 30), 'avc1.640033');
  assert.equal(exportCodec(1920, 1080, 60), 'avc1.640033');
  assert.equal(exportCodec(3840, 2160, 30), 'avc1.640033');
  assert.equal(exportCodec(3840, 2160, 60), 'avc1.640034');
});

test('exportFallbackCandidates steps down fps, width, and quality without duplicates', () => {
  const candidates = exportFallbackCandidates({ width: 3840, framerate: 60, quality: 'high' });
  assert.deepEqual(candidates.slice(0, 4), [
    { width: 3840, framerate: 60, quality: 'high' },
    { width: 3840, framerate: 30, quality: 'high' },
    { width: 1920, framerate: 60, quality: 'high' },
    { width: 1920, framerate: 30, quality: 'high' },
  ]);
  const keys = candidates.map(c => `${c.width}:${c.framerate}:${c.quality}`);
  assert.equal(new Set(keys).size, keys.length);
});

test('resolveSupportedExportConfig falls back from unsupported 4K to 1920 cleanly', async () => {
  const tried = [];
  const resolved = await resolveSupportedExportConfig(
    fakeGeometry,
    { width: 3840, framerate: 60, quality: 'high' },
    async config => {
      tried.push({ width: config.width, framerate: config.framerate, codec: config.codec });
      if (config.width > 1920) return { supported: false };
      return { supported: true };
    },
  );
  assert.ok(resolved);
  assert.equal(resolved.fallback, true);
  assert.equal(resolved.geometry.width, 1920);
  assert.equal(resolved.videoConfig.width, 1920);
  assert.equal(resolved.videoConfig.framerate, 60);
  assert.deepEqual(tried.map(t => `${t.width}@${t.framerate}`), ['3840@60', '3840@30', '1920@60']);
});

test('resolveSupportedExportConfig continues past encoder errors and returns null if none match', async () => {
  const recovered = await resolveSupportedExportConfig(
    fakeGeometry,
    { width: 3840, framerate: 30, quality: 'high' },
    async config => {
      if (config.width === 3840) throw new TypeError('Unsupported level');
      return { supported: config.width === 1280 };
    },
  );
  assert.equal(recovered?.geometry.width, 1280);
  assert.equal(recovered?.fallback, true);

  const unsupported = await resolveSupportedExportConfig(
    fakeGeometry,
    { width: 1280, framerate: 30, quality: 'standard' },
    async () => ({ supported: false }),
  );
  assert.equal(unsupported, null);
});

test('download menu exposes width, fps, and quality controls wired into exportPreview', () => {
  assert.match(demoHtml, /id="export-width"/);
  assert.match(demoHtml, /value="1280"[\s\S]*value="1920"[\s\S]*value="3840"/);
  assert.match(demoHtml, /id="export-fps"/);
  assert.match(demoHtml, /value="30"[\s\S]*value="60"/);
  assert.match(demoHtml, /id="export-quality"/);
  assert.match(demoHtml, /value="standard"[\s\S]*value="high"/);
  assert.match(demoSource, /function exportGeometry\(targetWidth = EXPORT_WIDTH\)/);
  assert.match(demoSource, /resolveSupportedExportConfig/);
});
