import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  deterministicLayout,
  invokeMatpower,
  powerGridOutputDir,
  workspaceRoot
} from './powergrid-common.mjs';

const output = resolve(powerGridOutputDir);
const allowedRoot = resolve(join(workspaceRoot, 'public', 'data', 'powergrid'));
if (!output.startsWith(allowedRoot)) throw new Error('Power Grid output is outside public/data/powergrid.');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

console.log('Preparing MATPOWER case30 runtime assets...');
const preparation = await invokeMatpower('prepare', output, { timeout: 15 * 60 * 1000 });
const network = JSON.parse(await readFile(join(output, 'power_network.json'), 'utf8'));
const quality = JSON.parse(await readFile(join(output, 'quality.json'), 'utf8'));
const scenarioDirectory = join(output, 'scenarios');
const loadScales = Array.from({ length: 11 }, (_, index) => Number((1 + index * 0.05).toFixed(2)));
const outageBranchIds = ['', ...network.branches.map((branch) => branch.id)];
const packFiles = [];
for (const loadScale of loadScales) {
  const scaleCode = String(Math.round(loadScale * 100)).padStart(3, '0');
  const runs = [];
  for (const outageBranchId of outageBranchIds) {
    const suffix = outageBranchId || 'none';
    const rawFile = join(scenarioDirectory, `raw-load-${scaleCode}-outage-${suffix}.json`);
    runs.push(JSON.parse(await readFile(rawFile, 'utf8')));
    await rm(rawFile, { force: true });
  }
  const packFile = `scenarios/load-${scaleCode}.json`;
  packFiles.push(packFile);
  await writeFile(join(output, packFile), JSON.stringify({
    schemaVersion: 1,
    caseId: network.caseId,
    caseHash: network.caseHash,
    loadScale,
    runs
  }));
}
await writeFile(join(output, 'scenario_index.json'), JSON.stringify({
  schemaVersion: 1,
  caseId: network.caseId,
  caseHash: network.caseHash,
  loadScales,
  outageBranchIds,
  packFiles,
  scenarioCount: quality.scenarioCount,
  successfulScenarioCount: quality.successfulScenarioCount,
  failedScenarioCount: quality.failedScenarioCount
}));
const layout = deterministicLayout(network);
await writeFile(join(output, 'visualization_layout.json'), JSON.stringify(layout));
await writeFile(join(output, 'README.md'), [
  '# Power Grid runtime assets',
  '',
  'Generated from the standard MATPOWER case30 through MATPOWER 8.1 loadcase() and runpf().',
  'The source MATPOWER toolchain is local-only and is not copied into the static application.',
  '',
  '- Case SHA-256: ' + preparation.caseHash,
  '- Buses: ' + quality.sourceDimensions.busRows,
  '- Generators: ' + quality.sourceDimensions.generatorRows,
  '- Branches: ' + quality.sourceDimensions.branchRows,
  '- Precomputed scenarios: ' + quality.scenarioCount,
  ''
].join('\n'));

if (network.baseMVA !== 100
  || network.buses.length !== 30
  || network.generators.length !== 6
  || network.branches.length !== 41
  || quality.sourceDimensions.gencostRows !== 6
  || quality.scenarioCount !== 462) {
  throw new Error('Unexpected case30 dimensions: ' + JSON.stringify(quality.sourceDimensions));
}
console.log('Prepared ' + quality.scenarioCount + ' scenarios (' + quality.successfulScenarioCount + ' converged, ' + quality.failedScenarioCount + ' failed).');
console.log('Baseline maximum loading: ' + (quality.baselineMaximumLoadingRatio * 100).toFixed(2) + '%.');
