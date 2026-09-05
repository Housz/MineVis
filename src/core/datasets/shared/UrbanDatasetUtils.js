export const finiteNumber = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

export const hasValue = (value) =>
  value !== null && value !== undefined && value !== '';

export const rowsFrom = (result) =>
  result?.rows || result?.raw?.rows || result?.data || [];

export const normalizedBuildingId = (row = {}) =>
  String(row.building_id ?? row.buildingId ?? row.gml_id ?? row.gmlid ?? '').trim();

export function makeValidationReport({ errors = [], warnings = [], summary = {} } = {}) {
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    diagnostics: [
      ...errors.map((message) => ({ severity: 'error', code: 'urban-dataset-error', message })),
      ...warnings.map((message) => ({ severity: 'warning', code: 'urban-dataset-warning', message }))
    ],
    summary
  };
}

export function numericSummary(values) {
  const numeric = values.map(finiteNumber).filter((value) => value !== null);
  if (!numeric.length) return { count: 0, min: null, max: null, mean: null };
  return {
    count: numeric.length,
    min: Math.min(...numeric),
    max: Math.max(...numeric),
    mean: numeric.reduce((sum, value) => sum + value, 0) / numeric.length
  };
}

export function categoricalSummary(values) {
  const counts = new Map();
  values.filter(hasValue).forEach((value) => {
    const key = String(value);
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return {
    count: [...counts.values()].reduce((sum, value) => sum + value, 0),
    categories: [...counts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
  };
}
