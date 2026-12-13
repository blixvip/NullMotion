import { spawnSync } from 'node:child_process';
import { accessSync } from 'node:fs';

/**
 * Verifies that an imported reference catalog exists and FFmpeg is available on PATH.
 * Prints a single actionable error and exits 1 if either prerequisite is missing.
 */
export function ensureMediaPrerequisites(root) {
  const catalog = new URL('public/references/catalog.json', root);
  try {
    accessSync(catalog);
  } catch {
    console.error('No imported library (public/references/catalog.json). Run: python scripts/import-motionclone.py --source <MotionClone>');
    process.exit(1);
  }

  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (probe.error || probe.status !== 0) {
    console.error('FFmpeg was not found on PATH. See README "Requirements".');
    process.exit(1);
  }
}
