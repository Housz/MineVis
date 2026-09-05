import { describe, expect, it } from 'vitest';
import { largestUnoccludedRect } from '../../src/core/modules/SceneViewportInsets.js';

const rect = (left, top, width, height) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height
});

describe('SceneViewportInsets', () => {
  it('ignores system chrome that does not intersect the scene panel', () => {
    const root = rect(0, 70, 1000, 600);
    expect(largestUnoccludedRect(root, [rect(0, 0, 1000, 42)])).toEqual({
      x: 0, y: 0, width: 1000, height: 600
    });
  });

  it('uses one largest free viewport instead of consuming every touched edge', () => {
    const root = rect(0, 70, 1000, 600);
    const safe = largestUnoccludedRect(root, [rect(8, 50, 216, 138)]);
    expect(safe.width * safe.height).toBeGreaterThan(450_000);
    expect(safe.width).toBeGreaterThan(750);
    expect(safe.height).toBeGreaterThan(450);
  });

  it('frames below two system overlays at the upper corners', () => {
    const root = rect(0, 70, 1000, 600);
    const safe = largestUnoccludedRect(root, [
      rect(8, 50, 216, 138),
      rect(740, 50, 252, 180)
    ]);
    expect(safe.x).toBe(0);
    expect(safe.width).toBe(1000);
    expect(safe.y).toBe(166);
    expect(safe.height).toBe(434);
  });

  it('never returns a rectangle overlapping a central floating panel', () => {
    const root = rect(20, 30, 900, 500);
    const blocker = rect(370, 180, 220, 180);
    const safe = largestUnoccludedRect(root, [blocker]);
    const localBlocker = { x: 344, y: 144, width: 232, height: 192 };
    const overlaps = safe.x < localBlocker.x + localBlocker.width &&
      safe.x + safe.width > localBlocker.x && safe.y < localBlocker.y + localBlocker.height &&
      safe.y + safe.height > localBlocker.y;
    expect(overlaps).toBe(false);
  });
});
