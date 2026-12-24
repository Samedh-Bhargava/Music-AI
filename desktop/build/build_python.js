#!/usr/bin/env node
/**
 * Run build/python_bundle.py with the first available Python launcher.
 * On Windows only the `py` launcher may be on PATH, so try it first.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const script = path.join(__dirname, 'python_bundle.py');
const candidates = process.platform === 'win32'
  ? [['py', ['-3', script]], ['python', [script]], ['python3', [script]]]
  : [['python3', [script]], ['python', [script]]];

for (const [command, args] of candidates) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error && result.error.code === 'ENOENT') continue;
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

console.error(
  'Python was not found. Install Python 3.12 from https://www.python.org/downloads/ ' +
  'and enable "Add python.exe to PATH", then run this command again.'
);
process.exit(1);
