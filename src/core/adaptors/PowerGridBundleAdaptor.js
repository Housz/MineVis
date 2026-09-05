import { fetchText } from './adaptorUtils.js';

const bundleCache = new Map();

async function loadJson(path) {
  return JSON.parse(await fetchText(path));
}

function childPath(manifestPath, child) {
  if (!child) return '';
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(child)) return child;
  const base = String(manifestPath || '').replace(/[^/\\]+$/, '');
  return (base + child).replace(/\\/g, '/');
}

async function loadBundle(source) {
  if (source?.data?.manifest) return source.data;
  const cacheKey = String(source?.path || source?.name || 'powergrid-inline');
  if (!bundleCache.has(cacheKey)) {
    bundleCache.set(cacheKey, (async () => {
      const manifest = source?.data || source?.text
        ? (source.data || JSON.parse(source.text))
        : await loadJson(source.path);
      const assets = manifest.assets || {};
      const [network, operatingState, layout, scenarioIndex, quality] = await Promise.all([
        loadJson(childPath(source.path, assets.network)),
        loadJson(childPath(source.path, assets.operatingState)),
        loadJson(childPath(source.path, assets.layout)),
        loadJson(childPath(source.path, assets.scenarioIndex)),
        loadJson(childPath(source.path, assets.quality))
      ]);
      return {
        manifest,
        manifestPath: source.path,
        network,
        operatingState,
        layout,
        scenarioIndex,
        quality
      };
    })());
  }
  return bundleCache.get(cacheKey);
}

export class MATPOWERCaseBundleAdaptor {
  constructor() {
    this.id = 'MATPOWERCaseBundleAdaptor';
    this.label = 'MATPOWER Case Bundle Adaptor';
    this.kind = 'MATPOWER-generated semantic bundle';
  }

  supports(source) {
    return String(source?.bundleType || '').toLowerCase() === 'matpower-case';
  }

  async inspect(source) {
    const bundle = await loadBundle(source);
    return {
      kind: this.kind,
      fields: ['baseMVA', 'buses', 'branches', 'generators', 'busStates', 'generatorStates', 'branchStates'],
      paths: ['network', 'operatingState', 'layout', 'scenarioIndex'],
      summary: bundle.manifest?.counts || {},
      suggestedRoleMapping: {}
    };
  }

  async load(source) {
    const bundle = await loadBundle(source);
    return {
      source,
      kind: this.kind,
      raw: bundle,
      fields: ['baseMVA', 'buses', 'branches', 'generators', 'busStates', 'generatorStates', 'branchStates'],
      paths: ['network', 'operatingState', 'layout', 'scenarioIndex'],
      suggestedRoleMapping: {},
      summary: bundle.manifest?.counts || {}
    };
  }
}

export function clearPowerGridBundleCache() {
  bundleCache.clear();
}
