import { readdir, readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let count = 0;
async function check(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) { await check(url); continue; }
    if (!/\.(?:html|mjs|js)$/.test(entry.name)) continue;
    const source = await readFile(url, 'utf8');
    if (/https?:\/\/(?:127\.0\.0\.1|localhost):424[23]/.test(source)) throw new Error(`Personal companion URL: ${url}`);
    if (entry.name.endsWith('.mjs')) {
      const result = spawnSync(process.execPath, ['--check', fileURLToPath(url)], { stdio: 'inherit' });
      if (result.status) process.exit(result.status);
    }
    else if (entry.name.endsWith('.js')) new Script(source, { filename: url.pathname });
    else for (const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\bsrc\s*=|application\/json|application\/ld\+json/.test(match[1])) continue;
      new Script(match[2], { filename: url.pathname });
    }
    count++;
  }
}
await check(new URL('../public/', import.meta.url));
const nodeFiles = ['server.js', 'media.js'];
for (const directory of ['scripts', 'test']) {
  for (const entry of await readdir(new URL(`../${directory}/`, import.meta.url))) {
    if (/\.(?:js|mjs)$/.test(entry)) nodeFiles.push(`${directory}/${entry}`);
  }
}
for (const filename of nodeFiles) {
  const result = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(`../${filename}`, import.meta.url))], { stdio: 'inherit' });
  if (result.status) process.exit(result.status);
}
const python = spawnSync('python3', ['--version']);
if (!python.error) {
  const compiled = spawnSync('python3', ['-c', 'import ast,sys; ast.parse(open(sys.argv[1]).read())', fileURLToPath(new URL('./import-motionclone.py', import.meta.url))], { stdio: 'inherit' });
  if (compiled.status) process.exit(compiled.status);
}
console.log(`Checked ${count} UI files and ${nodeFiles.length} Node files; no personal companion URLs.`);
