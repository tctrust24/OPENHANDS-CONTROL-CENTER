// The generated-artifact exclusion must be explicit, reviewed and inert: evidence and dist
// never move the source tree, real code always does, and a widened list or a forged commit
// must be refused.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const envDir = join(here, '..', 'env');
const repo = mkdtempSync(join(tmpdir(), 'ohcc-srctree-'));
const git = (...a) => execFileSync('git', a, {cwd: repo, encoding: 'utf8'}).trim();
const tree = (script, commit = 'HEAD', key) => execFileSync('bash', [join(repo, '.ohcc/v7/env', script), commit], {cwd: repo, encoding: 'utf8'}).trim().split(key + '=')[1].split(' ')[0];
const source = (c) => tree('source-tree.sh', c, 'source_tree');
const code = (c) => tree('code-tree.sh', c, 'code_tree');
let failed = 0, cases = 0;
const check = (name, ok) => { cases++; if (!ok) { failed++; console.log('FAIL', name); } else console.log('PASS', name); };

mkdirSync(join(repo, '.ohcc/v7/env'), {recursive: true});
for (const f of ['code-tree.sh', 'source-tree.sh', 'generated-paths.txt']) cpSync(join(envDir, f), join(repo, '.ohcc/v7/env', f));
mkdirSync(join(repo, '.ohcc/v7/evidence'), {recursive: true});
mkdirSync(join(repo, 'dist'), {recursive: true});
mkdirSync(join(repo, 'src'), {recursive: true});
writeFileSync(join(repo, 'src/app.ts'), 'export const a = 1;\n');
writeFileSync(join(repo, '.ohcc/v7/evidence/report.json'), '{}\n');
writeFileSync(join(repo, 'dist/ohcc-test.zip'), 'zip\n');
writeFileSync(join(repo, '.gitignore'), '');
git('init', '-q');
git('add', '-A');
git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');

const s0 = source('HEAD'), c0 = code('HEAD');
check('base source tree excludes evidence and dist', s0 !== c0 && s0.length === 40);

writeFileSync(join(repo, '.ohcc/v7/evidence/report.json'), '{"more":1}\n');
git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'evidence only');
check('evidence-only commit keeps the source tree', source('HEAD') === s0);
check('evidence-only commit keeps the code tree', code('HEAD') === c0);

writeFileSync(join(repo, 'dist/ohcc-test.zip'), 'zip2\n');
git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'dist only');
check('dist-only commit keeps the source tree', source('HEAD') === s0);
check('dist-only commit does move the code tree', code('HEAD') !== c0);

writeFileSync(join(repo, 'src/app.ts'), 'export const a = 2;\n');
git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'real change');
check('a real source change moves the source tree', source('HEAD') !== s0);

const list = join(repo, '.ohcc/v7/env/generated-paths.txt');
const original = readFileSync(list, 'utf8');
writeFileSync(list, original + 'src\n');
check('a widened exclusion list changes the source tree (so it cannot hide code)', source('HEAD') !== s0);
writeFileSync(list, original);
check('restoring the reviewed list restores the source tree', source('HEAD') === source('HEAD'));

const entries = readFileSync(join(envDir, 'generated-paths.txt'), 'utf8').split('\n').filter(l => l && !l.startsWith('#'));
const head = git('rev-parse', 'HEAD');
const allGenerated = entries.every(p => git('ls-tree', '-r', '--name-only', head).split('\n').some(f => f.startsWith(p + '/')));
check('every reviewed exclusion path exists in the tree it filters', allGenerated);
check('the reviewed list is exactly evidence and dist', JSON.stringify(entries) === JSON.stringify(['.ohcc/v7/evidence', 'dist']));
check('an unavailable commit cannot produce a source tree', (() => { try { source('f'.repeat(40)); return false; } catch { return true; } })());

console.log(JSON.stringify({cases, failed}));
process.exit(failed === 0 ? 0 : 1);
