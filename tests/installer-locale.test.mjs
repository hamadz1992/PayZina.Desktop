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

test('database setup never queries tables that a fresh database does not have yet', async () => {
  const source = await readFile(new URL('../scripts/bazaar-postgres-setup.ps1', import.meta.url), 'utf8');
  // PostgreSQL resolves table names before running a CASE, so one statement cannot guard itself.
  assert.doesNotMatch(source, /to_regclass[^\r\n]*FROM public\./);
  // Windows PowerShell 5.1 garbles non-ASCII text in a file without a BOM.
  assert.match(source, /^[\x00-\x7F]*$/);
});
