import { appPath } from '../../../../utils/appPath.js';

const ENGINE_URL = 'http://127.0.0.1:4175';
const packCache = new Map();

async function fetchJson(path, options = {}) {
  const response = await fetch(path, options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || payload.diagnostics?.join?.(' ') || 'Power-flow request failed.');
  return payload;
}

function scaleCode(loadScale) {
  return String(Math.round(Number(loadScale) * 100)).padStart(3, '0');
}

function normalizeRequest(network, { loadScale = 1, outageBranchId = null } = {}) {
  const scale = Number(loadScale);
  const normalized = Number((1 + Math.round((scale - 1) / 0.05) * 0.05).toFixed(2));
  if (!Number.isFinite(scale) || scale < 1 || scale > 1.5 || Math.abs(scale - normalized) > 1e-8) {
    throw new Error('Load scale must be between 1.00 and 1.50 in 0.05 increments.');
  }
  if (outageBranchId) {
    const branch = network.getBranch(outageBranchId);
    if (!branch) throw new Error('Unknown outage branch ID.');
    if (Number(branch.status) !== 1) throw new Error('The selected source branch is already out of service.');
  }
  return { loadScale: normalized, outageBranchId: outageBranchId || null };
}

async function serviceHealth(network, signal) {
  const health = await fetchJson(ENGINE_URL + '/api/powergrid/health', { signal });
  return health.ok
    && health.engine === 'MATPOWER'
    && health.caseId === network.caseId
    && health.caseHash === network.caseHash
    && health.catalogHash === network.caseHash;
}

async function tryLive(network, request) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 650);
  try {
    if (!await serviceHealth(network, controller.signal)) return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
  return fetchJson(ENGINE_URL + '/api/powergrid/runpf', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      caseId: network.caseId,
      caseHash: network.caseHash,
      loadScale: request.loadScale,
      outageBranchId: request.outageBranchId
    })
  });
}

async function staticPack(loadScale) {
  const code = scaleCode(loadScale);
  if (!packCache.has(code)) {
    packCache.set(code, fetchJson(appPath('/data/powergrid/case30/scenarios/load-' + code + '.json')));
  }
  return packCache.get(code);
}

async function staticScenario(loadScale, outageBranchId) {
  const pack = await staticPack(loadScale);
  const target = outageBranchId || '';
  const run = (pack.runs || []).find((item) => String(item.scenario?.outageBranchId || '') === target);
  if (!run) throw new Error('The requested precomputed MATPOWER scenario is unavailable.');
  return run;
}

export class PowerFlowEngineClient {
  constructor(network) {
    this.network = network;
  }

  async run(parameters, { preferLive = true } = {}) {
    const request = normalizeRequest(this.network, parameters);
    const live = preferLive ? await tryLive(this.network, request) : null;
    return live || staticScenario(request.loadScale, request.outageBranchId);
  }

  async runPair(parameters, options = {}) {
    const [baseline, active] = await Promise.all([
      staticScenario(1, null),
      this.run(parameters, options)
    ]);
    return { baseline, active };
  }

  clearStaticCache() {
    packCache.clear();
  }
}
