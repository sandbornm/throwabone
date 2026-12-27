import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
