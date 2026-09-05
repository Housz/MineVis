import { SelectionSetController } from '../../../selection/SelectionSetController.js';
import { UrbanBuildingLayer } from './UrbanBuildingLayer.js';

export class UrbanOperatorBase {
  constructor(nodeModel, inputs = {}) {
    this.nodeModel = nodeModel;
    this.inputs = inputs;
    this.id = nodeModel.id;
    this.functionId = this.id;
    this.disposers = [];
    this.panels = [];
    this.params = { ...(nodeModel.params || {}) };
  }

  async attachBase({ sceneManager, context, contributionRegistry, functionId }) {
    this.sceneManager = sceneManager;
    this.context = context;
    this.contributionRegistry = contributionRegistry;
    this.functionId = functionId ?? this.id;
    const building = this.inputs.building;
    if (!building || (building.semanticClass || building.contract?.class) !== 'UrbanBuilding') {
      throw new Error('Urban analysis requires an UrbanBuildingDataset input.');
    }
    this.selectionController = new SelectionSetController({
      context,
      type: 'urbanBuilding',
      selectionType: 'urbanBuilding',
      primaryContextKey: 'selectedUrbanBuilding',
      maxItems: Math.max(1, Number(this.params.maxComparedItems) || 8),
      source: `${this.id}:urban-building-selection`
    });
    this.layer = new UrbanBuildingLayer({
      dataset: building,
      ownerId: this.id,
      opacity: Number(this.params.opacity ?? 0.92)
    });
    sceneManager.scene.add(this.layer.group);
    sceneManager.focusOnObject?.(this.layer.group);
    sceneManager.setFeaturePickables?.(
      this.id,
      this.layer.meshes,
      (hit) => this.layer.resolvePick(hit),
      (pick, event) => this.handleBuildingPick(pick, event)
    );
    this.disposers.push(this.selectionController.subscribe(
      (selection) => this.applySelection(selection),
      { immediate: true }
    ));
  }

  handleBuildingPick(pick, event = {}) {
    if (!pick?.id) return false;
    this.selectionController.applyPointerSelection(pick.id, event);
    return true;
  }

  applySelection(selection = this.selectionController?.getState()) {
    if (!selection) return;
    this.layer?.setSelection(
      selection.ids,
      selection.primaryId,
      this.selectionController.colorsFor(selection.ids)
    );
    if (this.panelsReady) this.updateSelectionViews?.(selection);
    this.sceneManager?.requestRenderBurst?.();
  }

  registerContribution(item) {
    this.contributionRegistry.register({
      ownerId: this.id,
      functionId: this.functionId,
      visible: true,
      opacity: 1,
      ...item
    });
  }

  registerLayerContribution(id, label, objectSystem) {
    this.registerContribution({
      id,
      label,
      type: 'scene-layer',
      contributionKind: 'layer',
      semanticRole: 'state',
      objectSystem,
      host: 'main-3d-scene',
      show: () => this.layer.setVisible(true),
      hide: () => this.layer.setVisible(false),
      setOpacity: (value) => this.layer.setOpacity(value),
      focus: () => this.sceneManager.focusOnObject?.(this.layer.group),
      cleanup: () => this.layer?.dispose()
    });
  }

  registerPanelContribution({
    id,
    label,
    element,
    kind = 'panel',
    semanticRole = 'detail',
    objectSystem = 'urbanBuilding',
    region = 'right',
    profile = 'table',
    size = {}
  }) {
    this.panels.push(element);
    this.registerContribution({
      id,
      label,
      type: kind,
      contributionKind: kind,
      semanticRole,
      objectSystem,
      host: region === 'bottom' ? 'bottom-panel' : 'right-panel',
      element,
      layout: {
        preferredRegion: region,
        preferredSize: {
          width: size.width || (region === 'bottom' ? 620 : 300),
          height: size.height || (region === 'bottom' ? 270 : 320)
        },
        content: {
          profile,
          padding: ['chart', 'canvas', 'scene'].includes(profile) ? 'none' : 'compact',
          overflow: ['chart', 'canvas', 'scene'].includes(profile) ? 'hidden' : 'auto'
        }
      },
      show: () => this.onPanelShown?.(id),
      hide: () => {},
      cleanup: () => element?.remove?.()
    });
  }

  cleanupUrbanBase() {
    this.panelsReady = false;
    this.disposers.splice(0).forEach((dispose) => dispose?.());
    this.selectionController?.dispose?.();
    this.sceneManager?.clearFeaturePickables?.(this.id);
    this.layer?.dispose?.();
    this.panels.splice(0).forEach((panel) => panel?.remove?.());
  }
}
