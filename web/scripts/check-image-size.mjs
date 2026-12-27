// Fails if any installed or locked copy of image-size is older than 2.0.3.
// vinext pins image-size 2.0.2, which has high DoS advisories; the override in
// package.json lifts it to 2.0.3. This check runs in the required CI job so a
// lockfile refresh that drops the override fails CI instead of passing quietly.
// Copies are identified by the package's declared name, so npm aliases
// (for example "legacy-image-parser": "npm:image-size@2.0.2") are caught too.
import { readdirSync, readFileSync, existsSync, statSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN = [2, 0, 3];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function isBelowMin(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(version ?? ''));
  if (!m) return true;
  const v = [Number(m[1]), Number(m[2]), Number(m[3])];
  for (let i = 0; i < 3; i++) {
    if (v[i] !== MIN[i]) return v[i] < MIN[i];
  }
  return m[4] !== undefined;
}

function readJson(p) {
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function isImageSizeDir(dir) {
  return readJson(join(dir, 'package.json'))?.name === 'image-size';
}

// Walks package directories under node_modules, including nested installs.
// Symlinks are followed only when they resolve to a directory, and each real
// directory is visited once so linked packages and cycles are safe.
export function findInstalled(dir, found = [], seen = new Set()) {
  if (!existsSync(dir)) return found;
  const real = realpathSync(dir);
  if (seen.has(real)) return found;
  seen.add(real);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.bin') continue;
    const p = join(dir, entry.name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    if (isImageSizeDir(p)) found.push({ path: p, version: readJson(join(p, 'package.json')).version });
    findInstalled(p, found, seen);
  }
  return found;
}

export function findLocked(lock) {
  return Object.entries(lock.packages ?? {})
    .filter(([path, meta]) => {
      if (!path.includes('node_modules/')) return false;
      if (meta.name) return meta.name === 'image-size';
      return path === 'node_modules/image-size' || path.endsWith('/node_modules/image-size');
    })
    .map(([path, meta]) => ({ path, version: meta.version }));
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  const entries = [...findLocked(lock), ...findInstalled(join(root, 'node_modules'))];
  const bad = entries.filter((e) => isBelowMin(e.version));
  for (const e of entries) console.log(`${e.path}: image-size@${e.version}`);
  if (bad.length) {
    console.error(`image-size older than 2.0.3 found: ${bad.map((e) => `${e.path}@${e.version}`).join(', ')}`);
    process.exit(1);
  }
  console.log('image-size check passed (all copies >= 2.0.3)');
}
