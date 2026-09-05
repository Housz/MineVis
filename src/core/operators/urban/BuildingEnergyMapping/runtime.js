import * as THREE from 'three';
import { generateCssGradient, sampleColor } from '../../../../utils/colors.js';
import { legendGradient, legendList } from '../../../../ui/RuntimeLegends.js';
import { UrbanOperatorBase } from '../shared/UrbanOperatorBase.js';
import {
  UrbanDistributionView,
  detailRows,
  formatUrbanValue,
  urbanPanel
} from '../shared/UrbanViews.js';

const CATEGORY_COLORS = [
  '#38bdf8', '#f59e0b', '#34d399', '#a78bfa', '#fb7185',
  '#22d3ee', '#facc15', '#60a5fa', '#f97316', '#84cc16'
];

export class BuildingEnergyMappingRuntime extends UrbanOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      activeAttribute: 'energySource',
      colormap: 'viridis',
      categoryFilter: null,
      rangeFilter: null,
      showUnmatched: true,
      opacity: 0.92,
      ...(nodeModel.params || {})
    };
    this.categoryColors = new Map();
  }

  async attach(options) {
    await this.attachBase(options);
    if (!this.inputs.energyProfile) throw new Error('Building Energy Mapping requires BuildingEnergyProfileDataset.');
    this.createPanels();
    this.registerContributions();
    this.installControls();
    this.updateAll();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.controlPanel = urbanPanel('Building Energy Mapping Controls', 'urban-energy-controls', `
      <div class="control-grid urban-control-grid">
        <label>Attribute<select class="urban-active-attribute"></select></label>
        <label>Color map<select class="urban-colormap">
          <option value="viridis">Viridis</option><option value="heat">Heat</option><option value="rainbow">Rainbow</option>
        </select></label>
        <label class="checkbox-row"><span>Show unmatched</span><input class="urban-show-unmatched" type="checkbox" /></label>
        <label>Opacity<input class="urban-opacity" type="range" min="0.1" max="1" step="0.02" /></label>
        <button class="urban-clear-filter" type="button">Clear distribution filter</button>
      </div>
    `);
    this.distributionPanel = urbanPanel(
      'Attribute Distribution',
      'urban-energy-distribution',
      '<div class="urban-distribution-host"></div>'
    );
    this.detailPanel = urbanPanel(
      'Building Detail',
      'urban-building-detail',
      '<div class="urban-detail-content"></div>'
    );
    this.summaryPanel = urbanPanel(
      'Coverage Summary',
      'urban-coverage-summary',
      '<div class="urban-summary-content"></div>'
    );
    this.legendPanel = urbanPanel(
      'Building Energy Legend',
      'urban-energy-legend',
      '<div class="urban-legend-content"></div>'
    );
    this.distributionView = new UrbanDistributionView(
      this.distributionPanel.querySelector('.urban-distribution-host'),
      { onSelect: (value) => this.toggleCategoryFilter(value) }
    );
  }

  registerContributions() {
    const register = () => {
      this.registerLayerContribution(
        `${this.id}:building-energy-layer`,
        '3D Building Energy Layer',
        'urbanBuildingEnergy'
      );
      this.registerPanelContribution({
        id: `${this.id}:controls`, label: 'Building Energy Mapping Controls',
        element: this.controlPanel, kind: 'control', semanticRole: 'control',
        objectSystem: 'urbanBuildingEnergy', region: 'right', profile: 'form'
      });
      this.registerPanelContribution({
        id: `${this.id}:distribution`, label: 'Attribute Distribution Chart',
        element: this.distributionPanel, kind: 'chart', semanticRole: 'detail',
        objectSystem: 'buildingEnergyProfile', region: 'bottom', profile: 'chart'
      });
      this.registerPanelContribution({
        id: `${this.id}:detail`, label: 'Building Detail',
        element: this.detailPanel, objectSystem: 'urbanBuilding', region: 'right'
      });
      this.registerPanelContribution({
        id: `${this.id}:summary`, label: 'Coverage Summary',
        element: this.summaryPanel, objectSystem: 'buildingEnergyProfile', region: 'right'
      });
      this.registerPanelContribution({
        id: `${this.id}:legend`, label: 'Building Energy Legend',
        element: this.legendPanel, kind: 'legend', semanticRole: 'legend',
        objectSystem: 'urbanBuildingEnergy', region: 'right'
      });
    };
    if (typeof this.contributionRegistry.transaction === 'function') {
      this.contributionRegistry.transaction(register);
    } else {
      register();
    }
  }

  installControls() {
    const attributes = this.inputs.energyProfile.listAttributes();
    const attribute = this.controlPanel.querySelector('.urban-active-attribute');
    attribute.innerHTML = attributes
      .map((item) => `<option value="${item.id}">${item.label}</option>`).join('');
    attribute.value = this.params.activeAttribute;
    const colormap = this.controlPanel.querySelector('.urban-colormap');
    const unmatched = this.controlPanel.querySelector('.urban-show-unmatched');
    const opacity = this.controlPanel.querySelector('.urban-opacity');
    colormap.value = this.params.colormap;
    unmatched.checked = this.params.showUnmatched;
    opacity.value = String(this.params.opacity);
    attribute.addEventListener('change', () => {
      this.params.activeAttribute = attribute.value;
      this.params.categoryFilter = null;
      this.nodeModel.params.activeAttribute = attribute.value;
      this.context.set('activeUrbanEnergyMetric', attribute.value, { source: this.id });
      this.updateAll();
    });
    colormap.addEventListener('change', () => {
      this.params.colormap = colormap.value;
      this.nodeModel.params.colormap = colormap.value;
      this.updateAll();
    });
    unmatched.addEventListener('change', () => {
      this.params.showUnmatched = unmatched.checked;
      this.updateLayer();
    });
    opacity.addEventListener('input', () => this.layer.setOpacity(Number(opacity.value)));
    this.controlPanel.querySelector('.urban-clear-filter').addEventListener('click', () => {
      this.params.categoryFilter = null;
      this.params.rangeFilter = null;
      this.context.set('urbanEnergyRangeFilter', null, { source: this.id });
      this.updateAll();
    });
  }

  categoryColor(value) {
    const key = String(value);
    if (!this.categoryColors.has(key)) {
      this.categoryColors.set(key, CATEGORY_COLORS[this.categoryColors.size % CATEGORY_COLORS.length]);
    }
    return this.categoryColors.get(key);
  }

  toggleCategoryFilter(value) {
    this.params.categoryFilter = String(this.params.categoryFilter) === String(value) ? null : value;
    this.context.set('urbanEnergyRangeFilter', this.params.categoryFilter
      ? { attribute: this.params.activeAttribute, category: this.params.categoryFilter }
      : null, { source: this.id });
    this.updateAll();
  }

  updateAll() {
    this.panelsReady = true;
    this.updateLayer();
    this.updateDistribution();
    this.updateSummary();
    this.updateLegend();
    this.updateSelectionViews(this.selectionController.getState());
  }

  updateLayer() {
    const dataset = this.inputs.energyProfile;
    const attribute = dataset.getAttribute(this.params.activeAttribute) || dataset.listAttributes()[0];
    if (!attribute) return;
    const summary = dataset.getSummary(attribute.id);
    const range = this.params.rangeFilter || { min: summary.min, max: summary.max };
    this.layer.setFeatureStyles((building) => {
      const value = dataset.getValue(building.buildingId, attribute.id);
      if (value === null || value === undefined || value === '') {
        return { color: '#64748b', opacity: this.params.showUnmatched ? 0.18 : 0 };
      }
      if (attribute.type === 'number') {
        const numeric = Number(value);
        const inside = range.min == null || range.max == null || (numeric >= range.min && numeric <= range.max);
        const normalized = (numeric - summary.min) / ((summary.max - summary.min) || 1);
        return { color: sampleColor(this.params.colormap, normalized), opacity: inside ? 1 : 0.08 };
      }
      const selected = !this.params.categoryFilter || String(value) === String(this.params.categoryFilter);
      return { color: this.categoryColor(value), opacity: selected ? 1 : 0.08 };
    });
    this.sceneManager.requestRenderBurst?.();
  }

  updateDistribution() {
    const dataset = this.inputs.energyProfile;
    const attribute = dataset.getAttribute(this.params.activeAttribute);
    if (!attribute) return;
    if (attribute.type === 'number') {
      this.distributionView.setHistogram(
        dataset.profiles.map((profile) => profile[attribute.field])
      );
    } else {
      this.distributionView.setCategorical(dataset.listCategories(attribute.id), this.params.categoryFilter);
    }
  }

  updateSummary() {
    const dataset = this.inputs.energyProfile;
    const attribute = dataset.getAttribute(this.params.activeAttribute);
    const coverage = dataset.getCoverage(attribute?.id);
    const summary = dataset.getSummary(attribute?.id);
    this.summaryPanel.querySelector('.urban-summary-content').innerHTML = detailRows([
      ['Attribute', attribute?.label],
      ['Available buildings', coverage.available],
      ['Total 3D buildings', coverage.total],
      ['Coverage', `${(coverage.fraction * 100).toFixed(1)}%`],
      ['Minimum', summary.min],
      ['Maximum', summary.max],
      ['Mean', summary.mean],
      ['Distinct categories', summary.categories?.length]
    ]);
  }

  updateLegend() {
    const dataset = this.inputs.energyProfile;
    const attribute = dataset.getAttribute(this.params.activeAttribute);
    const summary = dataset.getSummary(attribute?.id);
    const host = this.legendPanel.querySelector('.urban-legend-content');
    if (attribute?.type === 'number') {
      host.innerHTML = legendGradient({
        label: attribute.label,
        gradient: generateCssGradient(this.params.colormap),
        range: `${formatUrbanValue(summary.min)} – ${formatUrbanValue(summary.max)}`
      }) + legendList([{ label: 'No profile data', color: '#64748b', meta: 'missing' }]);
      return;
    }
    host.innerHTML = legendList([
      ...(summary.categories || []).slice(0, 12).map((item) => ({
        label: item.value,
        color: this.categoryColor(item.value),
        meta: String(item.count)
      })),
      { label: 'No profile data', color: '#64748b', meta: 'missing' }
    ]);
  }

  updateSelectionViews(selection) {
    if (!this.detailPanel) return;
    const id = selection?.primaryId;
    const building = id ? this.inputs.building.getBuilding(id) : null;
    const profile = id ? this.inputs.energyProfile.getProfile(id) : null;
    this.detailPanel.querySelector('.urban-detail-content').innerHTML = building
      ? detailRows([
          ['Building ID', building.buildingId],
          ['Address', building.address],
          ['Building use', building.building_use],
          ['Construction year', building.constructionYear],
          ['Gross area', formatUrbanValue(building.grossArea, 'm²')],
          ['Energy source', profile?.energy_source],
          ['Heating method', profile?.heating_method],
          ['Efficiency class', profile?.energy_efficiency_class],
          ['Certificate class', profile?.energy_certificate_class],
          ['Data source', profile?.source || 'CityGML / Energy Atlas']
        ])
      : '<div class="empty-state">Select a building in 3D.</div>';
  }

  cleanup() {
    this.distributionView?.dispose();
    this.cleanupUrbanBase();
  }
}
