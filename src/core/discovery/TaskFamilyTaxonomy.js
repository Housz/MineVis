const TASK_FAMILIES = [
  {
    code: 'ENV',
    label: 'Environmental State',
    description: 'Environmental monitoring, sensing, and state inspection.',
    aliases: ['environment', 'environmental', 'monitoring']
  },
  {
    code: 'VENT',
    label: 'Ventilation and Airflow',
    description: 'Ventilation networks, airflow states, and ventilation diagnostics.',
    aliases: ['ventilation', 'airflow']
  },
  {
    code: 'HAZ',
    label: 'Hazard Simulation and Response',
    description: 'Hazard scenarios, safety assessment, and emergency response.',
    aliases: ['hazard', 'emergency', 'response', 'safety']
  },
  {
    code: 'GEO',
    label: 'Geology Interpretation',
    description: 'Geological interpretation, resource analysis, and model validation.',
    aliases: ['geology', 'geological', 'geoscience']
  },
  {
    code: 'INFRA',
    label: 'Roadway and Infrastructure',
    description: 'Roadway, tunnel, and underground infrastructure analysis.',
    aliases: ['roadway', 'infrastructure', 'tunnel']
  },
  {
    code: 'PROD',
    label: 'Production Process',
    description: 'Mining production processes, operations, and performance.',
    aliases: ['production', 'process', 'operations']
  },
  {
    code: 'MOB',
    label: 'Personnel and Vehicle Mobility',
    description: 'Personnel, vehicle, and mobile-asset movement and routing.',
    aliases: ['personnel', 'vehicle', 'mobility', 'mobile']
  },
  {
    code: 'ROBOT',
    label: 'Robot and Equipment Operation',
    description: 'Robot, equipment, and autonomous operation analysis.',
    aliases: ['robot', 'equipment', 'autonomous']
  },
  {
    code: 'UBE',
    label: 'Urban Building Energy',
    description: 'Urban building, energy, consumption, and heating-demand analysis.',
    aliases: ['urban', 'building-energy', 'city-energy', 'kalasatama']
  },
  {
    code: 'UMOB',
    label: 'Urban Mobility',
    description: 'Urban road networks, route analysis, reachability, and mobility conditions.',
    aliases: ['urban-mobility', 'road-network', 'routing', 'reachability']
  },
  {
    code: 'UCLIM',
    label: 'Urban Climate',
    description: 'Urban climate projections and model-generated microclimate analysis.',
    aliases: ['urban-climate', 'microclimate', 'urclim', 'thermal-comfort']
  },
  {
    code: 'PGRID',
    label: 'Power Grid and Power System',
    description: 'Electrical networks, power-flow simulation, and operating-state analysis.',
    aliases: ['power-grid', 'power-system', 'matpower', 'power-flow']
  }
];

export const TaskFamilyTaxonomy = Object.freeze(
  TASK_FAMILIES.map((family) => Object.freeze({
    ...family,
    aliases: Object.freeze([...family.aliases])
  }))
);

const taskFamilyByCode = new Map(TaskFamilyTaxonomy.map((family) => [family.code, family]));

export function getTaskFamily(code) {
  return taskFamilyByCode.get(String(code || '').trim().toUpperCase()) || null;
}

export function normalizeTaskFamilies(values = []) {
  const normalized = [];
  const seen = new Set();
  for (const value of Array.isArray(values) ? values : [values]) {
    const code = String(value || '').trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    if (!taskFamilyByCode.has(code)) {
      throw new Error(`Unknown MineVis task-family code: ${value}.`);
    }
    seen.add(code);
    normalized.push(code);
  }
  return normalized;
}

export function normalizeDiscoveryKeyword(value) {
  return String(value || '')
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export function normalizeDiscoveryKeywords(values = []) {
  const normalized = [];
  const seen = new Set();
  for (const value of Array.isArray(values) ? values : [values]) {
    const keyword = normalizeDiscoveryKeyword(value);
    if (!keyword || seen.has(keyword)) continue;
    seen.add(keyword);
    normalized.push(keyword);
  }
  return normalized;
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export function normalizeDiscoveryMetadata(discovery = {}, legacyKeywords = []) {
  return Object.freeze({
    taskFamilies: Object.freeze(normalizeTaskFamilies(discovery.taskFamilies || [])),
    keywords: Object.freeze(normalizeDiscoveryKeywords([
      ...asArray(discovery.keywords),
      ...asArray(legacyKeywords)
    ]))
  });
}

export function normalizeOperatorTaxonomy(taxonomy = {}) {
  const {
    auxiliaryTags = [],
    taskFamilies = [],
    keywords = [],
    ...rest
  } = taxonomy;
  const discovery = normalizeDiscoveryMetadata(
    { taskFamilies, keywords },
    auxiliaryTags
  );
  return Object.freeze({
    ...rest,
    taskFamilies: discovery.taskFamilies,
    keywords: discovery.keywords
  });
}

export function normalizeNodeDiscovery(definition = {}) {
  if (definition.kind === 'operator') {
    const taxonomy = normalizeOperatorTaxonomy(definition.taxonomy || {});
    return Object.freeze({
      taskFamilies: taxonomy.taskFamilies,
      keywords: taxonomy.keywords
    });
  }
  if (definition.kind === 'module') {
    return normalizeDiscoveryMetadata(definition.discovery || { keywords: ['workspace'] });
  }
  return normalizeDiscoveryMetadata(definition.discovery || {});
}

export function taskFamilySearchTerms(code) {
  const family = getTaskFamily(code);
  if (!family) return [];
  return [family.code, family.label, ...family.aliases];
}
