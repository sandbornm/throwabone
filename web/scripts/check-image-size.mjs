// Fails if any installed or locked copy of image-size is older than 2.0.3.
// vinext pins image-size 2.0.2, which has high DoS advisories; the override in
// package.json lifts it to 2.0.3. This check runs in the required CI job so a
// lockfile refresh that drops the override fails CI instead of passing quietly.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN = [2, 0, 3];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function isBelowMin(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? ''));
  if (!m) return true;
  const v = [Number(m[1]), Number(m[2]), Number(m[3])];
  for (let i = 0; i < 3; i++) {
    if (v[i] !== MIN[i]) return v[i] < MIN[i];
  }
  return false;
}

export function findInstalled(dir, found = []) {
  if (!existsSync(dir)) return found;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const p = join(dir, entry.name);
    if (entry.name === 'image-size') {
      const pkg = join(p, 'package.json');
      if (existsSync(pkg)) found.push({ path: p, version: JSON.parse(readFileSync(pkg, 'utf8')).version });
    }
    if (entry.name.startsWith('@')) {
      for (const scoped of readdirSync(p, { withFileTypes: true })) {
        if (scoped.isDirectory()) findInstalled(join(p, scoped.name, 'node_modules'), found);
      }
    } else {
      findInstalled(join(p, 'node_modules'), found);
    }
  }
  return found;
}

export function findLocked(lock) {
  return Object.entries(lock.packages ?? {})
    .filter(([path]) => path === 'node_modules/image-size' || path.endsWith('/node_modules/image-size'))
    .map(([path, meta]) => ({ path, version: meta.version }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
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
