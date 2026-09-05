import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { invokeMatpower } from './powergrid-common.mjs';

const directory = await mkdtemp(join(tmpdir(), 'minevis-powergrid-'));
const output = join(directory, 'validation.json');
try {
  await invokeMatpower('validate', output, { timeout: 120000 });
  const result = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(result.matpowerVersion, '8.1');
  assert.equal(result.baseMVA, 100);
  assert.deepEqual(result.busSize, [30, 13]);
  assert.deepEqual(result.generatorSize, [6, 21]);
  assert.deepEqual(result.branchSize, [41, 13]);
  assert.deepEqual(result.gencostSize, [6, 7]);
  assert.equal(result.runs.length, 4);
  result.runs.forEach((run) => assert.equal(run.success, true, run.scenario.scenarioId));
  const combined = result.runs.find((run) =>
    run.scenario.loadScale === 1.5 && run.scenario.outageBranchId === 'BR_010');
  assert.ok(combined);
  assert.ok(Math.abs(combined.summary.minimumVm - 0.749695553) < 1e-6);
  console.log('MATPOWER case30 integration passed.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
