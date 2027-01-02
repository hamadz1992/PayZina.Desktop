import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Account names are translated by Windows (Administrateurs, Système), SIDs are not.
for (const script of ['bazaar-postgres-setup.ps1', 'repair-bazaar-db-ownership.ps1']) {
  test(`${script} grants access by SID, not by account name`, async () => {
    const source = await readFile(new URL(`../scripts/${script}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /FileSystemAccessRule\]::new\(\s*'/);
    assert.match(source, /SecurityIdentifier\]::new\('S-1-5-18'\)/);
    assert.match(source, /SecurityIdentifier\]::new\('S-1-5-32-544'\)/);
  });
}
