/**
 * Build static site: copy dist-pkg to dist/ and write model.json.
 */
import { cpSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, '..');
const distPkgDir = join(rootDir, 'dist-pkg');
const distDir = join(rootDir, 'dist');

export async function buildStatic(modelData, root) {
  const outDir = join(root, 'dist');
  const pkgDir = join(root, 'dist-pkg');
  mkdirSync(outDir, { recursive: true });
  cpSync(pkgDir, outDir, { recursive: true });
  writeFileSync(join(outDir, 'model.json'), JSON.stringify(modelData, null, 2), 'utf8');
}
