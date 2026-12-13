import { chmod, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeFfmpegStub(bin, { countFile, countChar = '1', data = 'aac-data', fail = false }) {
  const script = path.join(bin, 'ffmpeg.mjs');
  await writeFile(script, `
import { appendFileSync, writeFileSync } from 'node:fs';
const output = process.argv[process.argv.length - 1];
${fail ? `writeFileSync(output, 'partial');\nprocess.exit(1);` : `appendFileSync(${JSON.stringify(countFile)}, ${JSON.stringify(countChar)});\nwriteFileSync(output, ${JSON.stringify(data)});`}
`);

  if (process.platform === 'win32') {
    await writeFile(path.join(bin, 'ffmpeg.cmd'), `@"${process.execPath}" "%~dp0ffmpeg.mjs" %*\r\n`);
  } else {
    const sh = path.join(bin, 'ffmpeg');
    await writeFile(sh, `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/ffmpeg.mjs" "$@"\n`);
    await chmod(sh, 0o755);
  }
}
