import { describe, expect, test } from 'vitest';
import { remarkLayout } from './remarks';

describe('remark redline layout (AGU-53)', () => {
  const frame = { x: 1000, y: 500, width: 390, height: 844 };

  test('label sits left of the frame; line runs from label to the node edge', () => {
    const node = { x: 1080, y: 700, width: 200, height: 40 };
    const layout = remarkLayout(frame, node, 220, 24);
    // Label right edge ends one gap before the frame's left edge.
    expect(layout.labelX).toBe(1000 - 24 - 220);
    // The line starts just after the label and reaches the node's left edge.
    expect(layout.lineX).toBe(layout.labelX + 220 + 8);
    expect(layout.lineX + layout.lineLength).toBe(1080);
    // Vertically centered on the node.
    expect(layout.lineY).toBe(720);
  });

  test('a node hugging the frame edge still gets a minimum line length', () => {
    const node = { x: 970, y: 500, width: 10, height: 10 };
    const layout = remarkLayout(frame, node, 220, 24);
    expect(layout.lineLength).toBeGreaterThanOrEqual(16);
  });

  test('label baseline rides slightly above the line', () => {
    const node = { x: 1080, y: 700, width: 200, height: 40 };
    const layout = remarkLayout(frame, node, 220, 24);
    expect(layout.labelY).toBeLessThan(layout.lineY);
  });
});
