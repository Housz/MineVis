import { createWorkspacePanel } from '../../../../ui/RuntimePanels.js';
import { escapeHtml, formatScalar } from '../../shared/OperatorRuntimeUtils.js';

export const powerPanel = (title, className, body = '') =>
  createWorkspacePanel(title, 'power-panel ' + className, body);

export function detailRows(rows = []) {
  const content = rows
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => '<div class="detail-row"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></div>')
    .join('');
  return content || '<div class="empty-state">No data available.</div>';
}

export function formatPowerValue(value, unit = '', digits = 3) {
  const number = Number(value);
  return Number.isFinite(number)
    ? formatScalar(number, digits) + (unit ? ' ' + unit : '')
    : 'Not available';
}

export function metricColor(value, min, max, palette = ['#2563eb', '#22d3ee', '#f59e0b', '#ef4444']) {
  if (!Number.isFinite(Number(value))) return '#64748b';
  const t = max > min ? Math.max(0, Math.min(1, (Number(value) - min) / (max - min))) : 0.5;
  const index = Math.min(palette.length - 1, Math.floor(t * palette.length));
  return palette[index];
}
