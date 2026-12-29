// C01-C04, C08-C10: the engineering package that must exist before design work.
import assert from 'node:assert/strict';
import {TEAMS, DIRECTIONS, GITHUB_STANDARD, checkGitHubStandard, controlReady, admission, TEAMS_REQUIRED} from '../../../supabase/functions/openhands-control-center/v7/teams.mjs';
import * as controller from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';

const ids = [];
const check = (id, name, fn) => { fn(); ids.push(id); console.log('PASS', id, name); };
const BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

try {
  check('C01', 'four complex teams exist, each with a role, outputs and owned criteria', () => {
    assert.equal(TEAMS.length, TEAMS_REQUIRED);
    assert.deepEqual(TEAMS.map(t => t.id), ['ANALITIKA', 'ARHITEKTURA', 'SBORKA', 'STRAZH']);
    for (const team of TEAMS) {
      assert.ok(team.name && team.role.length > 20, team.id + ' has a role');
      assert.ok(team.outputs.length >= 2, team.id + ' has outputs');
      assert.ok(team.owns.length >= 1, team.id + ' owns criteria');
    }
  });

  check('C02', '38 engineering directions are present, unique and owned', () => {
    assert.equal(DIRECTIONS.length, 38);
    assert.equal(new Set(DIRECTIONS.map(d => d.id)).size, 38);
    assert.equal(new Set(DIRECTIONS.map(d => d.name)).size, 38);
    const teamIds = new Set(TEAMS.map(t => t.id));
    for (const direction of DIRECTIONS) assert.ok(teamIds.has(direction.team), direction.id + ' has a known team');
    for (const team of TEAMS) assert.ok(DIRECTIONS.some(d => d.team === team.id), team.id + ' owns at least one direction');
  });

  check('C03', 'the GitHub standard accepts a good change and refuses a bad one', () => {
    assert.equal(checkGitHubStandard({branch: 'ohcc-v7-development', message: 'P05: add teams', hasTests: true, hasEvidence: true}).ok, true);
    assert.deepEqual(checkGitHubStandard({branch: 'main', message: 'P05: add teams', hasTests: true, hasEvidence: true}).problems, ['BRANCH_PROTECTED']);
    assert.ok(checkGitHubStandard({branch: 'ohcc-v7-development', message: 'x', hasTests: true, hasEvidence: true}).problems.includes('COMMIT_MESSAGE'));
    assert.ok(checkGitHubStandard({branch: 'ohcc-v7-development', message: 'P05: add teams'}).problems.includes('TESTS_MISSING'));
    assert.ok(checkGitHubStandard({branch: 'ohcc-v7-development', message: 'P05: add teams', hasTests: true}).problems.includes('EVIDENCE_MISSING'));
    assert.equal(GITHUB_STANDARD.protectedBranches.includes('main'), true);
  });

  check('C04', 'control logic exists before design and does not depend on it', () => {
    assert.deepEqual(controlReady(controller), {ok: true, missing: []});
    assert.equal(controlReady({}).ok, false);
    const notAdmitted = admission({standard: {ok: true}, design: null, control: controlReady(controller)});
    assert.equal(notAdmitted.ok, false);
    assert.ok(notAdmitted.problems.includes('DESIGN_NOT_APPROVED'), 'design is the gate, not the control logic');
  });

  check('C08', 'each stage and each criterion carries its own task and team', () => {
    for (const phase of controller.PHASES) assert.ok(typeof controller.phaseState(phase, []) === 'object');
    const byPhase = new Map();
    for (const block of BLOCKS) byPhase.set(controller.phaseOf(block + '01'), true);
    assert.equal(byPhase.size, controller.PHASES.length, 'every phase owns at least one block');
    const addressed = controller.addressCriterion('G05', [{id: 'G05', status: 'OPEN', requirement: 'Скриншоты и файлы'}]);
    assert.equal(addressed.phase, 'P06');
    assert.equal(addressed.team, 'engineering');
  });

  check('C09', 'specialised criteria are routed to specialised teams, never to one generic owner', () => {
    const teams = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'].map(b => controller.teamOf(b + '01')));
    assert.ok(teams.size >= 4, 'more than one specialised team');
    assert.equal(controller.teamOf('C01'), 'design');
    assert.equal(controller.teamOf('H01'), 'interface');
    assert.equal(controller.teamOf('F01'), 'admission');
  });

  check('C10', 'the admission gate admits only a complete package and names every gap', () => {
    const complete = admission({
      standard: {ok: true},
      design: {approved: true},
      control: controlReady(controller),
    });
    assert.deepEqual(complete, {ok: true, problems: []});

    const empty = admission({teams: [], directions: [], standard: {ok: false}, design: null, control: {ok: false}});
    for (const problem of ['TEAMS_COUNT', 'DIRECTIONS_COUNT', 'GITHUB_STANDARD', 'DESIGN_NOT_APPROVED', 'CONTROL_NOT_READY']) {
      assert.ok(empty.problems.includes(problem), 'reports ' + problem);
    }
    const duplicate = admission({teams: [TEAMS[0], TEAMS[0], TEAMS[1], TEAMS[2]], directions: DIRECTIONS, standard: {ok: true}, design: {approved: true}, control: {ok: true}});
    assert.ok(duplicate.problems.includes('TEAMS_DUPLICATE'));

    const real = admission({standard: checkGitHubStandard({branch: 'ohcc-v7-development', message: 'P05: package', hasTests: true, hasEvidence: true}), design: null, control: controlReady(controller)});
    assert.deepEqual(real.problems, ['DESIGN_NOT_APPROVED'], 'the real package waits for the owner-approved design');
  });

  console.log(JSON.stringify({criteria: ids.length, ids}));
} finally {
  // nothing outside the sandbox was touched
}
