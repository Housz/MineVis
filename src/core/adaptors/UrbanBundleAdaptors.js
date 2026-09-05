import { appPath } from '../../utils/appPath.js';
import { fetchText } from './adaptorUtils.js';

async function loadJson(source) {
  if (source?.data) return source.data;
  if (source?.text) return JSON.parse(source.text);
  return JSON.parse(await fetchText(source.path));
}

function childPath(manifestPath, child) {
  if (!child) return '';
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(child)) return child;
  const base = String(manifestPath || '').replace(/[^/\\]+$/, '');
  return `${base}${child}`.replace(/\\/g, '/');
}

async function loadArrayBuffer(path) {
  const response = await fetch(appPath(path));
  if (!response.ok) throw new Error(`Failed to load ${path}: ${response.status}`);
  return response.arrayBuffer();
}

async function optionalBuffer(manifestPath, path) {
  if (!path) return null;
  try {
    return await loadArrayBuffer(childPath(manifestPath, path));
  } catch (error) {
    console.warn(`Optional Urban bundle asset could not be loaded: ${path}.`, error);
    return null;
  }
}

class UrbanBundleAdaptor {
  constructor({ id, label, bundleType }) {
    this.id = id;
    this.label = label;
    this.kind = 'Urban runtime bundle';
    this.bundleType = bundleType;
  }

  supports(source) {
    return String(source?.bundleType || '').toLowerCase() === this.bundleType.toLowerCase();
  }

  async inspect(source) {
    const manifest = await loadJson(source);
    return {
      kind: this.kind,
      fields: Object.keys(manifest),
      paths: Object.keys(manifest),
      summary: manifest.summary || manifest.counts || {},
      suggestedRoleMapping: {}
    };
  }
}

export class UrbanMobilityBundleAdaptor extends UrbanBundleAdaptor {
  constructor() {
    super({
      id: 'UrbanMobilityBundleAdaptor',
      label: 'Urban Mobility Bundle Adaptor',
      bundleType: 'urban-mobility-network'
    });
  }

  async load(source) {
    const manifest = await loadJson(source);
    const assets = manifest.assets || {};
    const [nodes, edges, paths, associations] = await Promise.all([
      loadArrayBuffer(childPath(source.path, assets.nodes)),
      loadArrayBuffer(childPath(source.path, assets.edges)),
      loadArrayBuffer(childPath(source.path, assets.paths)),
      optionalBuffer(source.path, assets.climateAssociations || assets.associations)
    ]);
    return {
      source,
      kind: this.kind,
      raw: {
        manifest,
        nodes: new Float32Array(nodes),
        edges: new Uint32Array(edges),
        paths: new Float32Array(paths),
        associations: associations ? new Uint32Array(associations) : null
      },
      fields: ['nodeId', 'edgeId', 'source', 'target', 'path', 'roadType', 'mobilityMode'],
      paths: ['nodes', 'edges', 'paths', 'associations'],
      suggestedRoleMapping: {},
      summary: manifest.counts || {}
    };
  }
}

export class UrbanClimateProjectionBundleAdaptor extends UrbanBundleAdaptor {
  constructor() {
    super({
      id: 'UrbanClimateProjectionBundleAdaptor',
      label: 'Urban Climate Projection Bundle Adaptor',
      bundleType: 'urban-climate-projection'
    });
  }

  async load(source) {
    const manifest = await loadJson(source);
    const values = await loadArrayBuffer(childPath(source.path, manifest.assets?.values));
    return {
      source,
      kind: this.kind,
      raw: { manifest, values: new Float32Array(values) },
      fields: ['modelCaseId', 'variableId', 'cellId', 'value'],
      paths: ['geometry.grid', 'states', 'fields'],
      suggestedRoleMapping: {},
      summary: manifest.counts || {}
    };
  }
}

export class UrbanMicroclimateBundleAdaptor extends UrbanBundleAdaptor {
  constructor() {
    super({
      id: 'UrbanMicroclimateBundleAdaptor',
      label: 'Urban Microclimate Bundle Adaptor',
      bundleType: 'urban-microclimate-simulation'
    });
  }

  async load(source) {
    const manifest = await loadJson(source);
    return {
      source,
      kind: this.kind,
      raw: { manifest, manifestPath: source.path },
      fields: ['timestep', 'support', 'variableId', 'components', 'value'],
      paths: ['geometry.surface', 'geometry.air', 'states', 'fields'],
      suggestedRoleMapping: {},
      summary: manifest.counts || {}
    };
  }
}
