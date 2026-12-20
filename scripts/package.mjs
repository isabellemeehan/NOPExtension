// Zips dist/chrome and dist/firefox into web-ext-artifacts/ for store upload.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const outDir = join(root, 'web-ext-artifacts');
mkdirSync(outDir, { recursive: true });
for (const target of ['chrome', 'firefox']) {
  const zip = join(outDir, `cookie-rejecter-${target}-${version}.zip`);
  rmSync(zip, { force: true });
  execFileSync('zip', ['-qr', zip, '.'], { cwd: join(root, 'dist', target) });
  console.log(`Wrote ${zip}`);
}
