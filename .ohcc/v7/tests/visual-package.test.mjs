// C06/C07: the visual package must be complete, present in the repository and match
// its own hashes byte for byte. Approval of the design direction stays with the owner.
import assert from 'node:assert/strict';
import {readFile, stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const OUT = new URL('../visual/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', OUT), 'utf8'));
const ids = [];
const check = (id, name, ok) => { assert.ok(ok, name); ids.push(id); console.log('PASS', id, name); };

const VIEWS = ['home', 'projects', 'detail', 'reports', 'commands', 'defects', 'defect-dialog', 'settings'];
const expected = [];
for (const [width] of manifest.viewports) for (const theme of manifest.themes) for (const view of VIEWS) expected.push(`${width}-${view}${theme === 'dark' ? '-dark' : ''}.png`);

const listed = manifest.files.map(f => f.file);
check('C06', 'the render package covers every screen and dialog at both widths and both themes',
  manifest.files.length === expected.length && expected.every(f => listed.includes(f)) && new Set(listed).size === listed.length);

let mismatched = [], wrongWidth = [], notPng = [];
const sums = new Map();
for (const entry of manifest.files) {
  const bytes = await readFile(new URL(entry.file, OUT));
  if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) mismatched.push(entry.file);
  if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') notPng.push(entry.file);
  if (bytes.readUInt32BE(16) !== entry.width) wrongWidth.push(entry.file);
  sums.set(entry.file, createHash('sha256').update(bytes).digest('hex'));
  const size = (await stat(new URL(entry.file, OUT))).size;
  assert.equal(size, entry.bytes, 'size of ' + entry.file);
}
check('C07', 'the materials live in the repository and every byte matches the published hash',
  mismatched.length === 0 && notPng.length === 0 && wrongWidth.length === 0 && sums.size === expected.length);

const sumsFile = (await readFile(new URL('SHA256SUMS', OUT), 'utf8')).trim().split('\n').map(l => l.split(/\s+/));
const published = new Map(sumsFile.map(([hash, file]) => [file, hash]));
check('C07b', 'the published checksum file is the same set, not a stale copy',
  published.size === expected.length && [...published].every(([file, hash]) => sums.get(file) === hash));

console.log(JSON.stringify({criteria: [...new Set(ids.filter(x => ['C06', 'C07'].includes(x)))].length, ids: [...new Set(ids.filter(x => ['C06', 'C07'].includes(x)))], files: manifest.files.length}));
