import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The packaged API and the upgrade runner both use resources/node/node.exe.
const directory = new URL('../runtime/node-bin/', import.meta.url);
const target = new URL('node.exe', directory);
if (process.platform === 'win32') {
  mkdirSync(directory, { recursive: true });
  copyFileSync(process.execPath, target);
}
const binary = readFileSync(target);
if (binary.toString('ascii', 0, 2) !== 'MZ' ||
    binary.toString('ascii', binary.readUInt32LE(60), binary.readUInt32LE(60) + 4) !== 'PE\0\0') {
  throw new Error('Invalid Windows Node runtime at ' + fileURLToPath(target));
}
