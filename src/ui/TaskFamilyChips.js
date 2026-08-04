import { getTaskFamily } from '../core/discovery/TaskFamilyTaxonomy.js';

export function createTaskFamilyChip(code, { className = '', label = null } = {}) {
  const family = getTaskFamily(code);
  const chip = document.createElement('span');
  chip.className = ['task-family-chip', className].filter(Boolean).join(' ');
  chip.dataset.family = family?.code || String(code || '').toUpperCase();
  chip.textContent = label || family?.code || code;
  chip.title = family ? `${family.code} — ${family.label}` : String(code || '');
  return chip;
}

export function appendTaskFamilyChips(parent, codes = [], { limit = Infinity, className = '' } = {}) {
  const visible = codes.slice(0, limit);
  visible.forEach((code) => parent.appendChild(createTaskFamilyChip(code, { className })));
  if (codes.length > limit) {
    const overflow = document.createElement('span');
    overflow.className = ['task-family-chip', 'task-family-chip-more', className].filter(Boolean).join(' ');
    overflow.textContent = `+${codes.length - limit}`;
    overflow.title = codes.slice(limit).join(', ');
    parent.appendChild(overflow);
  }
  return parent;
}
