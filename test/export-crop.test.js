import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverCrop } from '../public/export-geometry.mjs';

test('vertical reference is cropped to the card width and centered vertically', () => {
  const card = { x: 0, y: 0, w: 1600, h: 900 };
  const { sourceX, sourceY, sourceW, sourceH } = coverCrop(1080, 1920, card);
  assert.equal(sourceX, 0, 'no horizontal crop for a film narrower than the card ratio');
  assert.equal(sourceW, 1080, 'source keeps the full width');
  assert.ok(Math.abs(sourceH / sourceW - card.h / card.w) < 1e-9, 'source crop has the card aspect ratio');
  assert.ok(Math.abs(sourceY - (1920 - sourceH) / 2) < 1e-9, 'source crop is vertically centered');
});

test('wide reference is cropped to the card height and centered horizontally', () => {
  const card = { x: 0, y: 0, w: 1600, h: 900 };
  const { sourceX, sourceY, sourceW, sourceH } = coverCrop(2560, 1080, card);
  assert.equal(sourceY, 0, 'no vertical crop for a film with a wider ratio than the card');
  assert.equal(sourceH, 1080, 'source keeps the full height');
  assert.ok(Math.abs(sourceW / sourceH - card.w / card.h) < 1e-9, 'source crop has the card aspect ratio');
  assert.ok(Math.abs(sourceX - (2560 - sourceW) / 2) < 1e-9, 'source crop is horizontally centered');
});

test('matching aspect ratio keeps the full source frame uncropped', () => {
  const card = { x: 0, y: 0, w: 1600, h: 900 };
  const { sourceX, sourceY, sourceW, sourceH } = coverCrop(1920, 1080, card);
  assert.equal(sourceX, 0);
  assert.equal(sourceY, 0);
  assert.equal(sourceW, 1920);
  assert.equal(sourceH, 1080);
});

test('zero-size box returns an empty crop without NaN', () => {
  assert.deepEqual(coverCrop(1920, 1080, { x: 0, y: 0, w: 0, h: 0 }), {
    sourceX: 0,
    sourceY: 0,
    sourceW: 0,
    sourceH: 0,
  });
  assert.deepEqual(coverCrop(1920, 1080, { x: 0, y: 0, w: 1600, h: 0 }), {
    sourceX: 0,
    sourceY: 0,
    sourceW: 0,
    sourceH: 0,
  });
});
