import { TaskFamilyTaxonomy } from '../core/discovery/TaskFamilyTaxonomy.js';
import {
  DatasetTaxonomy,
  OperatorTaxonomy,
  resolveDatasetTaxonomy
} from '../core/semantics/Taxonomies.js';
import { appendTaskFamilyChips } from './TaskFamilyChips.js';

const KIND_ORDER = Object.freeze(['data', 'operator', 'module']);
const KIND_LABELS = Object.freeze({
  data: 'Data',
  operator: 'Operators',
  module: 'Module'
});
const OPERATOR_CATEGORY_ORDER = Object.freeze(Object.keys(OperatorTaxonomy));

function categoryForResult(kind, result) {
  if (kind === 'data') {
    return resolveDatasetTaxonomy(result.category)?.class || result.category || 'Other Data';
  }
  if (kind === 'operator') {
    return result.definition.taxonomy?.primaryClass || result.category || 'Other Operators';
  }
  return null;
}

function categoryOrder(kind) {
  if (kind === 'data') return DatasetTaxonomy.map((item) => item.class);
  if (kind === 'operator') return OPERATOR_CATEGORY_ORDER;
  return [];
}

function groupCategoryResults(kind, results) {
  if (kind === 'module') return [{ category: null, results }];
  const buckets = new Map();
  results.forEach((result) => {
    const category = categoryForResult(kind, result);
    if (!buckets.has(category)) buckets.set(category, []);
    buckets.get(category).push(result);
  });
  const order = categoryOrder(kind);
  return [...buckets.entries()]
    .sort(([left], [right]) => {
      const leftIndex = order.indexOf(left);
      const rightIndex = order.indexOf(right);
      if (leftIndex >= 0 || rightIndex >= 0) {
        return (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) -
          (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex);
      }
      return left.localeCompare(right);
    })
    .map(([category, categoryResults]) => ({ category, results: categoryResults }));
}

function groupResults(results) {
  return KIND_ORDER
    .map((kind) => {
      const kindResults = results.filter((result) => result.definition.kind === kind);
      return {
        kind,
        label: KIND_LABELS[kind],
        results: kindResults,
        categories: groupCategoryResults(kind, kindResults)
      };
    })
    .filter((section) => section.results.length > 0);
}
export class NodeLibraryPicker {
  constructor({ index, onSelect, parent = document.body } = {}) {
    if (!index) throw new Error('NodeLibraryPicker requires a NodeDiscoveryIndex.');
    this.index = index;
    this.onSelect = onSelect;
    this.activeIndex = -1;
    this.taskFamily = null;
    this.openState = null;
    this.origin = null;

    this.root = document.createElement('div');
    this.root.id = 'node-library-picker';
    this.root.className = 'node-library-picker';
    this.root.hidden = true;
    this.root.inert = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Node library');

    this.searchInput = document.createElement('input');
    this.searchInput.className = 'node-library-search';
    this.searchInput.type = 'search';
    this.searchInput.placeholder = 'Search name, task, or keyword...';
    this.searchInput.setAttribute('aria-label', 'Search node library');
    this.searchInput.setAttribute('role', 'combobox');
    this.searchInput.setAttribute('aria-autocomplete', 'list');
    this.searchInput.setAttribute('aria-expanded', 'false');
    this.searchInput.setAttribute('aria-controls', 'node-library-results');

    this.familyBar = document.createElement('div');
    this.familyBar.className = 'node-library-families';
    this.familyBar.setAttribute('role', 'toolbar');
    this.familyBar.setAttribute('aria-label', 'Task-family filter');

    this.results = document.createElement('div');
    this.results.id = 'node-library-results';
    this.results.className = 'node-library-results';
    this.results.setAttribute('role', 'listbox');
    this.results.setAttribute('aria-label', 'Available nodes');

    this.root.append(this.searchInput, this.familyBar, this.results);
    parent.appendChild(this.root);

    this.searchInput.addEventListener('input', () => this.render());
    this.root.addEventListener('keydown', (event) => this.handleKeydown(event));
    document.addEventListener('pointerdown', (event) => {
      if (!this.isOpen()) return;
      if (this.root.contains(event.target) || this.openState?.trigger?.contains?.(event.target)) return;
      this.close({ restoreFocus: false });
    });
    window.addEventListener('resize', () => {
      if (this.isOpen()) this.place();
    });
  }

  isOpen() {
    return !this.root.hidden;
  }

  isOpenFor(trigger) {
    return this.isOpen() && this.openState?.trigger === trigger;
  }

  toggle(options = {}) {
    if (this.isOpenFor(options.trigger)) {
      this.close();
      return;
    }
    this.open(options);
  }

  open({ trigger = null, kinds = null, position = null, clientPoint = null } = {}) {
    this.openState = {
      trigger,
      kinds: kinds ? [...kinds] : null,
      position,
      clientPoint
    };
    this.origin = clientPoint
      ? { x: clientPoint.x, y: clientPoint.y }
      : null;
    this.taskFamily = null;
    this.searchInput.value = '';
    this.root.hidden = false;
    this.root.inert = false;
    this.root.style.visibility = 'hidden';
    this.searchInput.setAttribute('aria-expanded', 'true');
    trigger?.setAttribute?.('aria-expanded', 'true');
    this.render();
    this.place();
    this.root.style.visibility = '';
    this.searchInput.focus();
    this.searchInput.select();
  }

  close({ restoreFocus = true } = {}) {
    if (!this.isOpen()) return;
    const trigger = this.openState?.trigger;
    trigger?.setAttribute?.('aria-expanded', 'false');
    if (restoreFocus && trigger?.isConnected) trigger.focus({ preventScroll: true });
    else if (this.root.contains(document.activeElement)) document.activeElement?.blur?.();
    this.searchInput.setAttribute('aria-expanded', 'false');
    this.searchInput.removeAttribute('aria-activedescendant');
    this.root.inert = true;
    this.root.hidden = true;
    this.root.style.visibility = '';
    this.openState = null;
    this.origin = null;
    this.activeIndex = -1;
  }

  place() {
    if (!this.isOpen()) return;
    const margin = 6;
    const anchor = this.openState?.trigger?.getBoundingClientRect?.();
    const preferred = this.origin || {
      x: anchor?.left ?? margin,
      y: (anchor?.bottom ?? margin) + 4
    };
    const rect = this.root.getBoundingClientRect();
    const left = Math.max(margin, Math.min(preferred.x, window.innerWidth - rect.width - margin));
    const top = Math.max(margin, Math.min(preferred.y, window.innerHeight - rect.height - margin));
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
  }

  resultItems() {
    return [...this.results.querySelectorAll('.node-library-result')];
  }

  setActiveIndex(index) {
    const items = this.resultItems();
    if (!items.length) {
      this.activeIndex = -1;
      this.searchInput.removeAttribute('aria-activedescendant');
      return;
    }
    const next = Math.max(0, Math.min(index, items.length - 1));
    this.activeIndex = next;
    items.forEach((item, itemIndex) => {
      const active = itemIndex === next;
      item.classList.toggle('keyboard-active', active);
      item.setAttribute('aria-selected', String(active));
    });
    const activeItem = items[next];
    this.searchInput.setAttribute('aria-activedescendant', activeItem.id);
    activeItem.scrollIntoView({ block: 'nearest' });
  }

  handleKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
      return;
    }
    const navigationTarget = event.target === this.searchInput || event.target.closest?.('.node-library-result');
    if (!navigationTarget) return;
    const items = this.resultItems();
    if (!items.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.setActiveIndex((this.activeIndex + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.setActiveIndex(this.activeIndex <= 0 ? items.length - 1 : this.activeIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.setActiveIndex(items.length - 1);
    } else if (event.key === 'Enter' && this.activeIndex >= 0) {
      event.preventDefault();
      items[this.activeIndex].click();
    }
  }

  renderFamilyBar() {
    const query = this.searchInput.value;
    const kinds = this.openState?.kinds;
    const counts = this.index.facetCounts({ query, kinds });
    const allCount = this.index.search({ query, kinds }).length;
    this.familyBar.innerHTML = '';

    const addFilter = (code, label, count) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'node-library-family-filter';
      button.dataset.family = code || 'ALL';
      button.classList.toggle('is-active', this.taskFamily === code);
      button.setAttribute('aria-pressed', String(this.taskFamily === code));
      button.disabled = count === 0 && this.taskFamily !== code;
      button.title = code ? TaskFamilyTaxonomy.find((family) => family.code === code)?.label || label : 'All task families';
      const name = document.createElement('span');
      name.textContent = label;
      const total = document.createElement('span');
      total.className = 'node-library-family-count';
      total.textContent = String(count);
      button.append(name, total);
      button.addEventListener('click', () => {
        this.taskFamily = code;
        this.render();
        this.searchInput.focus();
      });
      this.familyBar.appendChild(button);
    };

    addFilter(null, 'All', allCount);
    TaskFamilyTaxonomy.forEach((family) => addFilter(family.code, family.code, counts[family.code] || 0));
  }

  renderResult(result, index) {
    const { definition, discovery, category, matchedKeyword } = result;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = `node-library-result-${index}`;
    button.className = `node-library-result kind-${definition.kind}`;
    button.dataset.typeId = definition.typeId;
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', 'false');
    button.title = [
      definition.label,
      category,
      matchedKeyword ? `Matched: ${matchedKeyword}` : null
    ].filter(Boolean).join(' - ');

    const label = document.createElement('span');
    label.className = 'node-library-result-label';
    label.textContent = definition.label;
    label.title = definition.label;
    button.appendChild(label);

    if (definition.deprecated) {
      const deprecated = document.createElement('span');
      deprecated.className = 'node-library-deprecated';
      deprecated.textContent = 'Legacy';
      button.appendChild(deprecated);
    }

    if (matchedKeyword) {
      const matched = document.createElement('span');
      matched.className = 'node-library-keyword-match';
      matched.textContent = `Matched: ${matchedKeyword}`;
      matched.title = `Matched keyword: ${matchedKeyword}`;
      button.appendChild(matched);
    }

    const chips = document.createElement('span');
    chips.className = 'node-library-result-families';
    appendTaskFamilyChips(chips, discovery.taskFamilies, { limit: 1, className: 'task-family-chip-compact' });
    if (chips.childElementCount) button.appendChild(chips);

    button.addEventListener('pointerenter', () => this.setActiveIndex(index));
    button.addEventListener('click', () => {
      const selectionContext = {
        position: this.openState?.position || null,
        source: this.openState?.clientPoint ? 'canvas' : 'toolbar'
      };
      this.close({ restoreFocus: false });
      this.onSelect?.(definition, selectionContext);
    });
    return button;
  }
  render() {
    if (!this.openState) return;
    this.renderFamilyBar();
    const results = this.index.search({
      query: this.searchInput.value,
      kinds: this.openState.kinds,
      taskFamily: this.taskFamily
    });
    this.results.innerHTML = '';
    this.activeIndex = -1;

    if (!results.length) {
      const empty = document.createElement('div');
      empty.className = 'node-library-empty';
      empty.textContent = 'No matching nodes.';
      this.results.appendChild(empty);
      this.searchInput.removeAttribute('aria-activedescendant');
      this.place();
      return;
    }

    const fragment = document.createDocumentFragment();
    let resultIndex = 0;
    groupResults(results).forEach((sectionModel) => {
      const section = document.createElement('section');
      section.className = `node-library-section kind-${sectionModel.kind}`;
      section.dataset.kind = sectionModel.kind;
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', sectionModel.label);

      const heading = document.createElement('div');
      heading.className = 'node-library-section-title';
      const headingLabel = document.createElement('span');
      headingLabel.textContent = sectionModel.label;
      const headingCount = document.createElement('span');
      headingCount.className = 'node-library-section-count';
      headingCount.textContent = String(sectionModel.results.length);
      heading.append(headingLabel, headingCount);
      section.appendChild(heading);

      const content = document.createElement('div');
      content.className = 'node-library-section-content';
      sectionModel.categories.forEach((categoryModel) => {
        const categoryGroup = document.createElement('div');
        categoryGroup.className = 'node-library-category-group';
        categoryGroup.setAttribute('role', 'group');
        if (categoryModel.category) {
          categoryGroup.setAttribute('aria-label', categoryModel.category);
          const categoryHeading = document.createElement('div');
          categoryHeading.className = 'node-library-category';
          categoryHeading.textContent = categoryModel.category;
          categoryGroup.appendChild(categoryHeading);
        }
        categoryModel.results.forEach((result) => {
          categoryGroup.appendChild(this.renderResult(result, resultIndex));
          resultIndex += 1;
        });
        content.appendChild(categoryGroup);
      });
      section.appendChild(content);
      fragment.appendChild(section);
    });
    this.results.appendChild(fragment);
    this.setActiveIndex(0);
    this.place();
  }
}
