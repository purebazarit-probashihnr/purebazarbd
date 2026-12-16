import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
const pathModule = readFileSync(resolve(publicDir, 'receipt-logo-path.js'), 'utf8');

describe('receipt logo path', () => {
  it('points to an existing public asset', () => {
    const scope = {};
    runInNewContext(pathModule, { self: scope, window: scope });

    const logoUrl = new URL(scope.PUREBAZAR_RECEIPT_LOGO_PATH, 'https://purebazar.test');
    assert.equal(logoUrl.pathname, '/brand/receipt-logo.png');
    assert.equal(logoUrl.search, '?v=3');
    assert.ok(existsSync(resolve(publicDir, logoUrl.pathname.slice(1))), `${logoUrl.pathname} is missing from frontend/public`);
  });
});
