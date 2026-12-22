import { createReadStream } from 'node:fs';
import { stat, rename, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';

/**
 * Parse a single-range HTTP `Range` header (`bytes=start-end`, `bytes=start-` or `bytes=-suffix`).
 * Returns `{ start, end }` (inclusive, clamped to the file) or `null` when the range is invalid or unsatisfiable.
 */
export function byteRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value || '');
  if (!match || (!match[1] && !match[2]) || size < 1) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start <= end && start < size ? { start, end } : null;
}

/**
 * Build `ETag` and `Last-Modified` headers from `fs.Stats`.
 */
export function validators(stats) {
  const mtimeMs = Math.floor(stats.mtimeMs);
  return {
    ETag: `W/"${stats.size.toString(16)}-${mtimeMs.toString(16)}"`,
    'Last-Modified': new Date(mtimeMs).toUTCString(),
  };
}

function matchesEtag(headerValue, etag) {
  const strongEtag = etag.replace(/^W\//, '');
  return headerValue.split(',').some(tag => {
    const trimmed = tag.trim();
    return trimmed === '*' || trimmed === etag || trimmed === strongEtag;
  });
}

/**
 * Check whether `If-None-Match` or `If-Modified-Since` matches the current validators.
 */
export function isNotModified(request, headers) {
  const ifNoneMatch = request.headers['if-none-match'];
  if (ifNoneMatch) return matchesEtag(ifNoneMatch, headers.ETag);
  const ifModifiedSince = request.headers['if-modified-since'];
  if (ifModifiedSince) {
    const since = Date.parse(ifModifiedSince);
    const modified = Date.parse(headers['Last-Modified']);
    return Number.isFinite(since) && Number.isFinite(modified) && modified <= since;
  }
  return false;
}

/**
 * Stream a local media file to the response, honouring `Range` requests (206) so the browser can seek
 * without reading the whole file. Responds 404 when the file is missing, 304 when validators match,
 * and 416 for a bad range.
 */
export async function streamVideo(request, response, filename, type = 'video/mp4') {
  let stats;
  try { stats = await stat(filename); } catch {
    response.writeHead(404); response.end('Reference unavailable.'); return;
  }
  const size = stats.size;
  const validatorHeaders = validators(stats);
  if (isNotModified(request, validatorHeaders)) {
    response.writeHead(304, { ...validatorHeaders, 'Cache-Control': 'no-cache' });
    response.end();
    return;
  }
  const ifRange = request.headers['if-range'];
  let useRange = Boolean(request.headers.range);
  if (useRange && ifRange) {
    const trimmed = ifRange.trim();
    if (trimmed.startsWith('"') || trimmed.startsWith('W/')) {
      useRange = matchesEtag(trimmed, validatorHeaders.ETag);
    } else {
      const since = Date.parse(trimmed);
      const modified = Date.parse(validatorHeaders['Last-Modified']);
      useRange = Number.isFinite(since) && Number.isFinite(modified) && modified <= since;
    }
  }
  const range = useRange ? byteRange(request.headers.range, size) : { start: 0, end: size - 1 };
  if (!range) { response.writeHead(416, { 'Content-Range': `bytes */${size}` }); response.end(); return; }
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Length': range.end - range.start + 1,
    'Cache-Control': 'no-cache',
    ...validatorHeaders,
  };
  if (useRange) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
  response.writeHead(useRange ? 206 : 200, headers);
  if (request.method === 'HEAD' || size === 0) { response.end(); return; }
  const stream = createReadStream(filename, range);
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}

// The preview export needs the reference's audio on its own. Extract it once as an ADTS AAC file
// (re-encoded at 192 kbps) and keep it beside the video; later requests reuse it. Concurrent
// requests for the same file share one FFmpeg run. Resolves to false if FFmpeg is missing or fails.
const extracting = new Map();
export function extractAudio(video, audio) {
  if (!extracting.has(audio)) {
    extracting.set(audio, (async () => {
      try { await stat(audio); return true; } catch {}
      const partial = audio + '.part';
      const ok = await new Promise(resolve => {
        const ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', video, '-vn', '-c:a', 'aac', '-b:a', '192k', '-f', 'adts', partial], { shell: process.platform === 'win32' });
        ffmpeg.on('error', () => resolve(false));
        ffmpeg.on('close', code => resolve(code === 0));
      });
      if (ok) await rename(partial, audio); else await unlink(partial).catch(() => {});
      return ok;
    })().finally(() => extracting.delete(audio)));
  }
  return extracting.get(audio);
}
