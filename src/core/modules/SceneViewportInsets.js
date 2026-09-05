const EMPTY_INSETS = Object.freeze({
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  safeRect: { x: 0, y: 0, width: 1, height: 1 }
});

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

function intersects(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Finds the largest axis-aligned part of a scene panel that is not covered by
 * floating/system chrome. All calculations are panel-local; page coordinates
 * never leak into SceneManager's viewport contract.
 */
export function largestUnoccludedRect(rootRect, occludingRects = [], gap = 6) {
  const width = Math.max(1, Number(rootRect?.width) || 1);
  const height = Math.max(1, Number(rootRect?.height) || 1);
  const rootLeft = Number(rootRect?.left ?? rootRect?.x) || 0;
  const rootTop = Number(rootRect?.top ?? rootRect?.y) || 0;
  const blockers = occludingRects.flatMap((rect) => {
    if (!rect || Number(rect.width) < 1 || Number(rect.height) < 1) return [];
    const rawLeft = Number(rect.left ?? rect.x) - rootLeft;
    const rawTop = Number(rect.top ?? rect.y) - rootTop;
    const rawRight = Number(rect.right ?? ((rect.left ?? rect.x) + rect.width)) - rootLeft;
    const rawBottom = Number(rect.bottom ?? ((rect.top ?? rect.y) + rect.height)) - rootTop;
    if (rawRight <= 0 || rawBottom <= 0 || rawLeft >= width || rawTop >= height) return [];
    const left = clamp(rawLeft - gap, 0, width);
    const top = clamp(rawTop - gap, 0, height);
    const right = clamp(rawRight + gap, 0, width);
    const bottom = clamp(rawBottom + gap, 0, height);
    return right > left && bottom > top
      ? [{ x: left, y: top, width: right - left, height: bottom - top }]
      : [];
  });
  if (!blockers.length) return { x: 0, y: 0, width, height };

  const xs = [...new Set([0, width, ...blockers.flatMap((rect) => [rect.x, rect.x + rect.width])])]
    .sort((a, b) => a - b);
  const ys = [...new Set([0, height, ...blockers.flatMap((rect) => [rect.y, rect.y + rect.height])])]
    .sort((a, b) => a - b);
  const rootCenter = { x: width / 2, y: height / 2 };
  let best = { x: 0, y: 0, width, height: 1 };
  let bestArea = 0;
  let bestDistance = Infinity;
  for (let xi = 0; xi < xs.length - 1; xi += 1) {
    for (let xj = xi + 1; xj < xs.length; xj += 1) {
      for (let yi = 0; yi < ys.length - 1; yi += 1) {
        for (let yj = yi + 1; yj < ys.length; yj += 1) {
          const candidate = { x: xs[xi], y: ys[yi], width: xs[xj] - xs[xi], height: ys[yj] - ys[yi] };
          if (blockers.some((blocker) => intersects(candidate, blocker))) continue;
          const area = candidate.width * candidate.height;
          const dx = candidate.x + candidate.width / 2 - rootCenter.x;
          const dy = candidate.y + candidate.height / 2 - rootCenter.y;
          const distance = dx * dx + dy * dy;
          if (area > bestArea || (area === bestArea && distance < bestDistance)) {
            best = candidate;
            bestArea = area;
            bestDistance = distance;
          }
        }
      }
    }
  }
  return best;
}

export class SceneViewportInsets {
  constructor({
    workspaceElement,
    sceneManager,
    layoutService,
    systemChromeService = null,
    toolbarElement = null
  }) {
    this.workspaceElement = workspaceElement;
    this.sceneManager = sceneManager;
    this.layoutService = layoutService;
    this.systemChromeService = systemChromeService;
    this.toolbarElement = toolbarElement;
    this.frame = 0;
    this.unsubscribe = layoutService?.subscribeLayout?.(() => this.requestUpdate()) || null;
    this.chromeUnsubscribe = systemChromeService?.subscribe?.(() => this.requestUpdate()) || null;
    this.resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => this.requestUpdate())
      : null;
    if (workspaceElement) this.resizeObserver?.observe(workspaceElement);
    if (toolbarElement) this.resizeObserver?.observe(toolbarElement);
    this.update();
  }

  requestUpdate() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.update();
    });
  }

  update() {
    const rootRect = this.workspaceElement?.getBoundingClientRect?.();
    if (!rootRect?.width || !rootRect?.height) {
      this.sceneManager?.setViewportInsets?.(EMPTY_INSETS);
      return EMPTY_INSETS;
    }
    const toolbarRect = this.toolbarElement?.getBoundingClientRect?.();
    const occludingRects = [
      ...(toolbarRect?.height ? [toolbarRect] : []),
      ...(this.layoutService?.getOccludingRects?.(this.workspaceElement) || []),
      ...(this.systemChromeService?.getOccludingRects?.() || [])
    ];
    const safeRect = largestUnoccludedRect(rootRect, occludingRects);
    const left = safeRect.x;
    const top = safeRect.y;
    const right = Math.max(0, rootRect.width - safeRect.x - safeRect.width);
    const bottom = Math.max(0, rootRect.height - safeRect.y - safeRect.height);
    const insets = { top, right, bottom, left, safeRect };
    this.sceneManager?.setViewportInsets?.(insets);
    return insets;
  }

  dispose() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.unsubscribe?.();
    this.chromeUnsubscribe?.();
    this.resizeObserver?.disconnect();
  }
}
