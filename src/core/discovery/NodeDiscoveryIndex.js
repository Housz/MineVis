import {
  TaskFamilyTaxonomy,
  normalizeNodeDiscovery,
  taskFamilySearchTerms
} from './TaskFamilyTaxonomy.js';

export function normalizeDiscoveryText(value) {
  return String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function textTokens(value) {
  const normalized = normalizeDiscoveryText(value);
  return normalized ? normalized.split(' ') : [];
}

function field(value) {
  const normalized = normalizeDiscoveryText(value);
  return {
    normalized,
    tokens: normalized ? normalized.split(' ') : []
  };
}

function tokenMatchesField(token, candidate) {
  if (!token || !candidate?.normalized) return false;
  return candidate.tokens.some((item) => item === token || item.startsWith(token));
}

function recordCategory(definition) {
  if (definition.kind === 'operator') {
    return definition.taxonomy?.primaryClass || definition.libraryCategory || 'Operator';
  }
  if (definition.kind === 'data') return definition.libraryCategory || 'Data';
  return definition.libraryCategory || 'Workspace';
}

function createRecord(definition) {
  const discovery = normalizeNodeDiscovery(definition);
  const familyText = discovery.taskFamilies
    .flatMap((code) => taskFamilySearchTerms(code))
    .join(' ');
  const keywordFields = discovery.keywords.map((keyword) => ({
    keyword,
    field: field(keyword)
  }));
  return Object.freeze({
    definition,
    kind: definition.kind,
    deprecated: Boolean(definition.deprecated),
    discovery,
    category: recordCategory(definition),
    fields: Object.freeze({
      label: field(definition.label),
      family: field(familyText),
      category: field([
        recordCategory(definition),
        definition.category,
        definition.taxonomy?.primaryClass
      ].filter(Boolean).join(' ')),
      typeId: field(definition.typeId)
    }),
    keywordFields: Object.freeze(keywordFields)
  });
}

function normalizeKinds(kinds) {
  if (!kinds) return null;
  const values = Array.isArray(kinds) ? kinds : [kinds];
  return new Set(values.map((value) => String(value).toLowerCase()));
}

function tokenMatch(record, token) {
  const visible = {
    label: tokenMatchesField(token, record.fields.label),
    family: tokenMatchesField(token, record.fields.family),
    category: tokenMatchesField(token, record.fields.category),
    typeId: tokenMatchesField(token, record.fields.typeId)
  };
  const keyword = record.keywordFields.some((candidate) => tokenMatchesField(token, candidate.field));
  return { ...visible, keyword, any: Object.values(visible).some(Boolean) || keyword };
}

function scoreRecord(record, normalizedQuery, queryTokens, matches) {
  let score = 0;
  if (normalizedQuery && record.fields.label.normalized === normalizedQuery) score += 10_000;
  else if (normalizedQuery && record.fields.label.normalized.startsWith(normalizedQuery)) score += 7_500;

  matches.forEach((match) => {
    if (match.label) score += 600;
    else if (match.family) score += 400;
    else if (match.category) score += 300;
    else if (match.keyword) score += 200;
    else if (match.typeId) score += 100;
  });

  if (queryTokens.length && matches.every((match) => match.label)) score += 1_000;
  return score;
}

function matchedKeyword(record, queryTokens, matches) {
  if (!queryTokens.length || matches.every((match) => match.label || match.family || match.category || match.typeId)) {
    return null;
  }
  const hiddenTokens = queryTokens.filter((token, index) => (
    matches[index].keyword &&
    !matches[index].label &&
    !matches[index].family &&
    !matches[index].category &&
    !matches[index].typeId
  ));
  if (!hiddenTokens.length) return null;
  return record.keywordFields
    .map((candidate) => ({
      keyword: candidate.keyword,
      count: hiddenTokens.filter((token) => tokenMatchesField(token, candidate.field)).length
    }))
    .filter((candidate) => candidate.count > 0)
    .sort((a, b) => b.count - a.count || a.keyword.localeCompare(b.keyword))[0]?.keyword || null;
}

export class NodeDiscoveryIndex {
  constructor(definitions = []) {
    this.records = Object.freeze(definitions.map(createRecord));
  }

  search({ query = '', kinds = null, taskFamily = null } = {}) {
    const kindSet = normalizeKinds(kinds);
    const family = taskFamily ? String(taskFamily).toUpperCase() : null;
    const normalizedQuery = normalizeDiscoveryText(query);
    const queryTokens = textTokens(query);
    const results = [];

    for (const record of this.records) {
      if (kindSet && !kindSet.has(record.kind)) continue;
      if (family && !record.discovery.taskFamilies.includes(family)) continue;
      const matches = queryTokens.map((token) => tokenMatch(record, token));
      if (matches.some((match) => !match.any)) continue;
      results.push({
        definition: record.definition,
        discovery: record.discovery,
        category: record.category,
        score: scoreRecord(record, normalizedQuery, queryTokens, matches),
        matchedKeyword: matchedKeyword(record, queryTokens, matches)
      });
    }

    return results.sort((a, b) => (
      Number(Boolean(a.definition.deprecated)) - Number(Boolean(b.definition.deprecated)) ||
      b.score - a.score ||
      a.definition.label.localeCompare(b.definition.label)
    ));
  }

  facetCounts({ query = '', kinds = null } = {}) {
    const counts = Object.fromEntries(TaskFamilyTaxonomy.map((family) => [family.code, 0]));
    this.search({ query, kinds }).forEach(({ discovery }) => {
      discovery.taskFamilies.forEach((code) => {
        counts[code] += 1;
      });
    });
    return counts;
  }
}
