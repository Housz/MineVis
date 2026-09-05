import { createWorkspacePanel } from '../../../../ui/RuntimePanels.js';
import { escapeHtml, formatScalar } from '../../shared/OperatorRuntimeUtils.js';

export const urbanPanel = (title, className, body = '') =>
  createWorkspacePanel(title, `urban-panel ${className}`, body);

export function detailRows(rows = []) {
  const content = rows
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => (
      `<div class="detail-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`
    )).join('');
  return content || '<div class="empty-state">No data available.</div>';
}

export const formatUrbanValue = (value, unit = '') => {
  if (value === null || value === undefined || value === '') return 'No data';
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? `${formatScalar(numeric, 2)}${unit ? ` ${unit}` : ''}`
    : String(value);
};

export class UrbanDistributionView {
  constructor(container, { onSelect = null } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.handleClick = (event) => {
      const item = event.target.closest('[data-distribution-value]');
      if (item) this.onSelect?.(item.dataset.distributionValue);
    };
    container.addEventListener('click', this.handleClick);
  }

  setCategorical(items = [], selected = null) {
    const max = Math.max(1, ...items.map((item) => item.count));
    this.container.innerHTML = `
      <div class="urban-distribution-list">
        ${items.map((item) => `
          <button type="button" class="urban-distribution-row${String(item.value) === String(selected) ? ' selected' : ''}"
            data-distribution-value="${escapeHtml(item.value)}">
            <span class="urban-distribution-label">${escapeHtml(item.value || 'Unknown')}</span>
            <span class="urban-distribution-bar"><i style="width:${(item.count / max) * 100}%"></i></span>
            <strong>${item.count}</strong>
          </button>
        `).join('')}
      </div>`;
  }

  setHistogram(values = [], bins = 18) {
    const numeric = values.map(Number).filter(Number.isFinite);
    if (!numeric.length) {
      this.container.innerHTML = '<div class="empty-state">No numeric values.</div>';
      return;
    }
    const min = Math.min(...numeric);
    const max = Math.max(...numeric);
    const width = (max - min) / bins || 1;
    const counts = Array.from({ length: bins }, () => 0);
    numeric.forEach((value) => {
      counts[Math.min(bins - 1, Math.floor((value - min) / width))] += 1;
    });
    const peak = Math.max(...counts, 1);
    this.container.innerHTML = `
      <div class="urban-histogram" aria-label="Attribute histogram">
        ${counts.map((count, index) => `
          <span style="height:${(count / peak) * 100}%" title="${formatScalar(min + index * width, 2)}: ${count}"></span>
        `).join('')}
      </div>
      <div class="urban-histogram-range"><span>${formatScalar(min, 2)}</span><span>${formatScalar(max, 2)}</span></div>`;
  }

  dispose() {
    this.container?.removeEventListener('click', this.handleClick);
  }
}
