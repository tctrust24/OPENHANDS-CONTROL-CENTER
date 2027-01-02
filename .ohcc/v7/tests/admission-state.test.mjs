// Admission header state. BLOCKED at render level: the overview tab only renders
// after a project is selected, which needs a live catalog this sandbox lacks.
// What is checkable here is that no perpetual "checking" label survives.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const results = [];
const run = (name, fn) => { try { fn(); results.push(name + ':PASS'); } catch (e) { results.push(name + ':FAIL ' + e.message); process.exitCode = 1; } };
run('no perpetual checking label remains', () => assert.doesNotMatch(src, /Проверяем допуск…/));
run('absent admission has an explicit unchecked label', () => assert.match(src, /caption\(overviewError\|\|"Допуск не проверен"\)/));
run('write access is only claimed from the server fact', () => {
  const claims = src.match(/Запись разрешена сервером/g) ?? [];
  assert.equal(claims.length, 1);
  assert.match(src, /overview\.writeEnabled\?"Запись разрешена сервером"/);
});
console.log(JSON.stringify({cases: results, renderLevel: 'BLOCKED: overview tab needs a selected project'}));
