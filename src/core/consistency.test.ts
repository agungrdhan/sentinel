import { describe, expect, test } from 'vitest';
import { scanConsistency } from './consistency';
import { MIXED, type ScannableNode } from './types';

const RED = { type: 'SOLID', color: { r: 1, g: 0, b: 0 } };

const node = (overrides: Partial<ScannableNode> = {}): ScannableNode => ({
  id: '1:1',
  name: 'Node',
  type: 'RECTANGLE',
  ...overrides
});

const frame = (children: ScannableNode[], overrides: Partial<ScannableNode> = {}): ScannableNode =>
  node({ id: '0:0', name: 'Screen', type: 'FRAME', children, ...overrides });

describe('scanConsistency (FR-04 / AGU-8)', () => {
  describe('fills', () => {
    test('raw fill is flagged with node name and property', () => {
      const result = scanConsistency(node({ name: 'Hero card', fills: [RED], fillStyleId: '' }));

      expect(result.violations).toHaveLength(1);
      expect(result.violations[0]).toMatchObject({ nodeName: 'Hero card', property: 'Fill' });
    });

    test('fill bound to a style is not flagged', () => {
      const result = scanConsistency(node({ fills: [RED], fillStyleId: 'S:abc' }));
      expect(result.violations).toHaveLength(0);
      expect(result.boundDecisions).toBe(1);
    });

    test('fill bound to a variable is not flagged', () => {
      const result = scanConsistency(
        node({ fills: [RED], fillStyleId: '', boundVariables: { fills: [{ id: 'V:1' }] } })
      );
      expect(result.violations).toHaveLength(0);
    });

    test('mixed fills count as an unbound decision', () => {
      const result = scanConsistency(node({ fills: [RED], fillStyleId: MIXED }));
      expect(result.violations[0]).toMatchObject({ property: 'Fill', detail: 'Mixed fill styles' });
    });

    test('node without fills adds no fill decision', () => {
      const result = scanConsistency(node({ fills: [] }));
      expect(result.totalDecisions).toBe(0);
    });
  });

  describe('strokes', () => {
    test('raw stroke is flagged', () => {
      const result = scanConsistency(node({ strokes: [RED], strokeStyleId: '' }));
      expect(result.violations[0]).toMatchObject({ property: 'Stroke' });
    });

    test('stroke bound to variable is not flagged', () => {
      const result = scanConsistency(
        node({ strokes: [RED], strokeStyleId: '', boundVariables: { strokes: [{ id: 'V:2' }] } })
      );
      expect(result.violations).toHaveLength(0);
    });
  });

  describe('typography', () => {
    test('text without a text style is flagged', () => {
      const result = scanConsistency(node({ type: 'TEXT', name: 'Title', textStyleId: '' }));
      expect(result.violations[0]).toMatchObject({ nodeName: 'Title', property: 'Typography' });
    });

    test('text with a text style is bound', () => {
      const result = scanConsistency(node({ type: 'TEXT', textStyleId: 'S:txt' }));
      expect(result.violations).toHaveLength(0);
      expect(result.boundDecisions).toBe(1);
    });

    test('text with typography variables is bound', () => {
      const result = scanConsistency(
        node({ type: 'TEXT', textStyleId: '', boundVariables: { fontSize: { id: 'V:3' } } })
      );
      expect(result.violations).toHaveLength(0);
    });

    test('mixed text styles are flagged with detail', () => {
      const result = scanConsistency(node({ type: 'TEXT', textStyleId: MIXED }));
      expect(result.violations[0]).toMatchObject({
        property: 'Typography',
        detail: 'Mixed text styles'
      });
    });
  });

  describe('effects', () => {
    test('raw effect is flagged; bound effect is not', () => {
      const raw = scanConsistency(node({ effects: [{ type: 'DROP_SHADOW' }], effectStyleId: '' }));
      expect(raw.violations[0]).toMatchObject({ property: 'Effect' });

      const bound = scanConsistency(
        node({ effects: [{ type: 'DROP_SHADOW' }], effectStyleId: 'S:fx' })
      );
      expect(bound.violations).toHaveLength(0);
    });
  });

  describe('corner radius', () => {
    test('non-zero raw radius is flagged; zero radius is not a decision', () => {
      const raw = scanConsistency(node({ cornerRadius: 8 }));
      expect(raw.violations[0]).toMatchObject({ property: 'Corner radius' });

      const zero = scanConsistency(node({ cornerRadius: 0 }));
      expect(zero.totalDecisions).toBe(0);
    });

    test('radius bound to a variable is not flagged', () => {
      const result = scanConsistency(
        node({ cornerRadius: 8, boundVariables: { topLeftRadius: { id: 'V:4' } } })
      );
      expect(result.violations).toHaveLength(0);
    });
  });

  describe('auto-layout spacing', () => {
    test('raw item spacing and padding are flagged per property', () => {
      const result = scanConsistency(
        frame([], { layoutMode: 'VERTICAL', itemSpacing: 12, paddingLeft: 16, paddingTop: 0 })
      );

      const properties = result.violations.map((v) => v.property);
      expect(properties).toContain('Item spacing');
      expect(properties).toContain('Padding left');
      expect(properties).not.toContain('Padding top');
    });

    test('spacing bound to variables is not flagged', () => {
      const result = scanConsistency(
        frame([], {
          layoutMode: 'HORIZONTAL',
          itemSpacing: 12,
          paddingLeft: 16,
          boundVariables: { itemSpacing: { id: 'V:5' }, paddingLeft: { id: 'V:6' } }
        })
      );
      expect(result.violations).toHaveLength(0);
      expect(result.boundDecisions).toBe(2);
    });

    test('non-auto-layout frame has no spacing decisions', () => {
      const result = scanConsistency(frame([], { layoutMode: 'NONE', itemSpacing: 12 }));
      expect(result.totalDecisions).toBe(0);
    });

    // AGU-58: with spacing set to Auto (space-between), Figma still reports
    // the last numeric itemSpacing even though it isn't applied.
    test('Auto spacing (space-between) is never flagged as a raw value', () => {
      const result = scanConsistency(
        frame([], {
          layoutMode: 'HORIZONTAL',
          itemSpacing: 16,
          primaryAxisAlignItems: 'SPACE_BETWEEN',
          paddingLeft: 16
        })
      );
      const properties = result.violations.map((v) => v.property);
      expect(properties).not.toContain('Item spacing');
      // Padding still applies in Auto mode and stays checked.
      expect(properties).toContain('Padding left');
    });
  });

  describe('detached components', () => {
    test('a detached instance inside the screen is flagged', () => {
      const result = scanConsistency(
        frame([node({ name: 'Button', type: 'FRAME', detached: true })])
      );
      expect(result.violations[0]).toMatchObject({
        nodeName: 'Button',
        property: 'Detached component'
      });
    });

    // AGU-59: the evaluated root is the subject of the scan, not a design
    // decision inside it - owners detach full-page template instances just
    // to make the screen readable, and that must not be flagged.
    test('the evaluated root frame itself is never flagged as detached', () => {
      const result = scanConsistency(
        frame([node({ name: 'Child', type: 'FRAME', detached: true })], {
          name: 'Edit Account Info',
          detached: true
        })
      );
      const detachedNames = result.violations
        .filter((v) => v.property === 'Detached component')
        .map((v) => v.nodeName);
      expect(detachedNames).toEqual(['Child']);
    });
  });

  describe('traversal', () => {
    test('children are scanned recursively', () => {
      const result = scanConsistency(
        frame([
          node({ id: '1:1', name: 'A', fills: [RED], fillStyleId: '' }),
          frame([node({ id: '1:2', name: 'B', type: 'TEXT', textStyleId: '' })], { id: '0:1' })
        ])
      );

      expect(result.violations.map((v) => v.nodeName)).toEqual(['A', 'B']);
      expect(result.nodesScanned).toBe(4);
    });

    test('invisible nodes are skipped entirely', () => {
      const result = scanConsistency(
        frame([node({ visible: false, fills: [RED], children: [node({ fills: [RED] })] })])
      );
      expect(result.totalDecisions).toBe(0);
    });
  });

  describe('violation values (feed FR-05 recommendations)', () => {
    test('raw solid fill carries its hex value', () => {
      const result = scanConsistency(node({ fills: [RED], fillStyleId: '' }));
      expect(result.violations[0].value).toBe('#FF0000');
    });

    test('raw radius and spacing carry their numeric values', () => {
      const radius = scanConsistency(node({ cornerRadius: 8 }));
      expect(radius.violations[0].value).toBe(8);

      const spacing = scanConsistency(frame([], { layoutMode: 'VERTICAL', itemSpacing: 12 }));
      expect(spacing.violations[0].value).toBe(12);
    });
  });

  describe('score', () => {
    test('score is bound / total, rounded to a whole percent', () => {
      const result = scanConsistency(
        frame([
          node({ id: '1:1', fills: [RED], fillStyleId: 'S:a' }),
          node({ id: '1:2', fills: [RED], fillStyleId: 'S:b' }),
          node({ id: '1:3', fills: [RED], fillStyleId: '' })
        ])
      );

      expect(result.totalDecisions).toBe(3);
      expect(result.boundDecisions).toBe(2);
      expect(result.score).toBe(67);
    });

    test('a screen with no design decisions scores 100', () => {
      const result = scanConsistency(frame([]));
      expect(result.score).toBe(100);
    });
  });
});
