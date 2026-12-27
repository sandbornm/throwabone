import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBelowMin, findInstalled, findLocked } from './check-image-size.mjs';

test('versions below 2.0.3, including the 2.0.3 prerelease, are rejected', () => {
  for (const v of ['2.0.2', '1.2.1', '2.0.3-rc.1', '2.0.3-beta', '', undefined, 'garbage']) {
    assert.equal(isBelowMin(v), true, String(v));
  }
  for (const v of ['2.0.3', '2.0.3+build.1', '2.0.4', '2.1.0', '3.0.0-rc.1']) {
    assert.equal(isBelowMin(v), false, v);
  }
});

test('lockfile scan finds aliased and nested image-size copies', () => {
  const lock = {
    packages: {
      '': { name: 'web' },
      'node_modules/image-size': { version: '2.0.3' },
      'node_modules/legacy-image-parser': { name: 'image-size', version: '2.0.2' },
      'node_modules/foo/node_modules/image-size': { version: '2.0.1' },
      'node_modules/vinext': { version: '1.0.0-beta.5', dependencies: { 'image-size': '2.0.2' } },
    },
  };
  assert.deepEqual(findLocked(lock).map((e) => e.version).sort(), ['2.0.1', '2.0.2', '2.0.3']);
});

test('installed scan finds aliased copies by declared package name', () => {
  const dir = mkdtempSync(join(tmpdir(), 'image-size-check-'));
  try {
    const nm = join(dir, 'node_modules');
    mkdirSync(join(nm, 'image-size'), { recursive: true });
    writeFileSync(join(nm, 'image-size', 'package.json'), JSON.stringify({ name: 'image-size', version: '2.0.3' }));
    mkdirSync(join(nm, 'legacy-image-parser'), { recursive: true });
    writeFileSync(join(nm, 'legacy-image-parser', 'package.json'), JSON.stringify({ name: 'image-size', version: '2.0.2' }));
    mkdirSync(join(nm, 'other'), { recursive: true });
    writeFileSync(join(nm, 'other', 'package.json'), JSON.stringify({ name: 'other', version: '1.0.0' }));
    assert.deepEqual(findInstalled(nm).map((e) => e.version).sort(), ['2.0.2', '2.0.3']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('installed scan skips symlinks to files and handles linked packages', async () => {
  const { symlinkSync } = await import('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'image-size-links-'));
  try {
    const nm = join(dir, 'node_modules');
    const linked = join(dir, 'linked-pkg');
    mkdirSync(join(nm, 'image-size'), { recursive: true });
    writeFileSync(join(nm, 'image-size', 'package.json'), JSON.stringify({ name: 'image-size', version: '2.0.3' }));
    mkdirSync(linked, { recursive: true });
    writeFileSync(join(linked, 'package.json'), JSON.stringify({ name: 'linked-pkg', version: '1.0.0' }));
    writeFileSync(join(linked, 'readme.txt'), 'not a directory');
    symlinkSync(join(linked, 'readme.txt'), join(linked, 'readme-link.txt'));
    symlinkSync(linked, join(nm, 'linked-pkg'));
    symlinkSync(nm, join(linked, 'cycle-node_modules'));
    assert.deepEqual(findInstalled(nm).map((e) => e.version), ['2.0.3']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI exits nonzero when a locked or installed copy is older than 2.0.3', async () => {
  const { spawnSync } = await import('node:child_process');
  const { cpSync } = await import('node:fs');
  const script = fileURLToPath(new URL('./check-image-size.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'image-size-cli-'));
  try {
    mkdirSync(join(dir, 'scripts'));
    cpSync(script, join(dir, 'scripts', 'check-image-size.mjs'));
    const run = () => spawnSync(process.execPath, [join(dir, 'scripts', 'check-image-size.mjs')]).status;
    writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/image-size': { version: '2.0.3' } } }));
    assert.equal(run(), 0);
    writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/image-size': { version: '2.0.2' } } }));
    assert.equal(run(), 1);
    writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ packages: {} }));
    mkdirSync(join(dir, 'node_modules', 'alias'), { recursive: true });
    writeFileSync(join(dir, 'node_modules', 'alias', 'package.json'), JSON.stringify({ name: 'image-size', version: '2.0.2' }));
    assert.equal(run(), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
