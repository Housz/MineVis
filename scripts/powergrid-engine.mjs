import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  invokeMatpower,
  powerGridOutputDir,
  powerGridPaths,
  sourceHash
} from './powergrid-common.mjs';

const port = Number(process.env.MINEVIS_POWERGRID_ENGINE_PORT || 4175);
const paths = powerGridPaths();
const localCaseHash = await sourceHash(paths.casePath);
const manifest = JSON.parse(await readFile(join(powerGridOutputDir, 'manifest.json'), 'utf8'));
const network = JSON.parse(await readFile(join(powerGridOutputDir, 'power_network.json'), 'utf8'));
const branchRows = new Map(network.branches.map((branch) => [branch.id, Number(branch.sourceIndex)]));
const cache = new Map();

function send(response, status, payload) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'cache-control': 'no-store'
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('Request body is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function normalizeRequest(body) {
  if (body.caseId !== 'case30') throw new Error('Only the registered case30 case is available.');
  if (body.caseHash !== localCaseHash || body.caseHash !== manifest.caseHash) {
    throw new Error('The requested case hash does not match the local MATPOWER case and runtime assets.');
  }
  const loadScale = Number(body.loadScale);
  const step = Math.round((loadScale - 1) / 0.05);
  const normalizedScale = Number((1 + step * 0.05).toFixed(2));
  if (!Number.isFinite(loadScale) || loadScale < 1 || loadScale > 1.5
    || Math.abs(loadScale - normalizedScale) > 1e-9) {
    throw new Error('loadScale must be between 1.00 and 1.50 in 0.05 increments.');
  }
  const outageBranchId = body.outageBranchId || null;
  const outageRow = outageBranchId ? branchRows.get(String(outageBranchId)) : 0;
  if (outageBranchId && !outageRow) throw new Error('Unknown outage branch ID.');
  const sourceBranch = outageBranchId
    ? network.branches.find((branch) => branch.id === outageBranchId)
    : null;
  if (sourceBranch && Number(sourceBranch.status) === 0) {
    throw new Error('The selected source branch is already out of service.');
  }
  return { loadScale: normalizedScale, outageBranchId, outageRow };
}

const server = createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    send(response, 204, {});
    return;
  }
  if (request.method === 'GET' && request.url === '/api/powergrid/health') {
    send(response, 200, {
      ok: true,
      engine: 'MATPOWER',
      version: manifest.matpowerVersion,
      caseId: manifest.caseId,
      caseHash: localCaseHash,
      catalogHash: manifest.caseHash
    });
    return;
  }
  if (request.method !== 'POST' || request.url !== '/api/powergrid/runpf') {
    send(response, 404, { error: 'Not found.' });
    return;
  }
  let directory = null;
  try {
    const body = await readJson(request);
    const scenario = normalizeRequest(body);
    const key = scenario.loadScale.toFixed(2) + ':' + (scenario.outageBranchId || 'none');
    if (cache.has(key)) {
      send(response, 200, cache.get(key));
      return;
    }
    directory = await mkdtemp(join(tmpdir(), 'minevis-powergrid-engine-'));
    const output = join(directory, 'result.json');
    await invokeMatpower('run', output, {
      loadScale: scenario.loadScale,
      outageRow: scenario.outageRow,
      executionMode: 'live',
      timeout: 120000
    });
    const result = JSON.parse(await readFile(output, 'utf8'));
    cache.set(key, result);
    send(response, 200, result);
  } catch (error) {
    send(response, 400, { success: false, diagnostics: [error.message] });
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log('MineVis Power Grid engine listening on http://127.0.0.1:' + port);
  console.log('MATPOWER case hash: ' + localCaseHash);
});
