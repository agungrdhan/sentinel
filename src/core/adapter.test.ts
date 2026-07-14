import { describe, expect, test } from 'vitest';
import { toScannable, type FigmaLikeNode } from './adapter';
import { MIXED } from './types';

const FIGMA_MIXED = Symbol('figma.mixed');

const fig = (overrides: Partial<FigmaLikeNode> = {}): FigmaLikeNode => ({
  id: '1:1',
  name: 'Node',
  type: 'RECTANGLE',
  ...overrides
});

describe('toScannable (main-thread node adaptation)', () => {
  test('copies identity, style ids, and geometry properties', () => {
    const result = toScannable(
      fig({
        type: 'TEXT',
        fills: [{ type: 'SOLID' }],
        fillStyleId: 'S:a',
        textStyleId: 'S:t',
        cornerRadius: 4,
        layoutMode: 'VERTICAL',
        itemSpacing: 8,
        paddingLeft: 16,
        boundVariables: { fills: [{ id: 'V:1' }] }
      }),
      FIGMA_MIXED
    );

    expect(result).toMatchObject({
      id: '1:1',
      type: 'TEXT',
      fillStyleId: 'S:a',
      textStyleId: 'S:t',
      cornerRadius: 4,
      itemSpacing: 8,
      paddingLeft: 16
    });
    expect(result.boundVariables).toEqual({ fills: [{ id: 'V:1' }] });
  });

  test('converts figma.mixed symbols to the MIXED sentinel', () => {
    const result = toScannable(
      fig({ fills: FIGMA_MIXED, fillStyleId: FIGMA_MIXED, textStyleId: FIGMA_MIXED, cornerRadius: FIGMA_MIXED }),
      FIGMA_MIXED
    );

    expect(result.fills).toBe(MIXED);
    expect(result.fillStyleId).toBe(MIXED);
    expect(result.textStyleId).toBe(MIXED);
    expect(result.cornerRadius).toBe(MIXED);
  });

  test('marks nodes with detachedInfo as detached', () => {
    expect(toScannable(fig({ detachedInfo: { type: 'local' } }), FIGMA_MIXED).detached).toBe(true);
    expect(toScannable(fig(), FIGMA_MIXED).detached).toBe(false);
  });

  test('adapts children recursively', () => {
    const result = toScannable(
      fig({ type: 'FRAME', children: [fig({ id: '2:1', children: [fig({ id: '3:1' })] })] }),
      FIGMA_MIXED
    );

    expect(result.children?.[0].id).toBe('2:1');
    expect(result.children?.[0].children?.[0].id).toBe('3:1');
  });

  test('does not descend into instance internals', () => {
    const result = toScannable(
      fig({ type: 'INSTANCE', children: [fig({ id: '2:1', fills: [{ type: 'SOLID' }] })] }),
      FIGMA_MIXED
    );

    expect(result.children).toEqual([]);
  });
});
