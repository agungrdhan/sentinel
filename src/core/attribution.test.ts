import { describe, expect, test } from 'vitest';
import {
  applyForeignViolations,
  attributeComponents,
  attributeStyles,
  collectBoundStyleUsages,
  type InstanceComponentInfo,
  type StyleInfo
} from './attribution';
import { MIXED, type ConsistencyResult, type ScannableNode } from './types';

const node = (overrides: Partial<ScannableNode> = {}): ScannableNode => ({
  id: '1:1',
  name: 'Node',
  type: 'RECTANGLE',
  ...overrides
});

describe('key-exact DS attribution (P2 FR-13 / AGU-24)', () => {
  describe('collectBoundStyleUsages', () => {
    test('collects fill/stroke/text/effect style bindings with property labels', () => {
      const usages = collectBoundStyleUsages(
        node({
          id: '0:0',
          type: 'FRAME',
          children: [
            node({ id: '1:1', name: 'Card', fillStyleId: 'S:a', strokeStyleId: 'S:b' }),
            node({ id: '1:2', name: 'Title', type: 'TEXT', textStyleId: 'S:t', effectStyleId: 'S:e' })
          ]
        })
      );
      expect(usages).toEqual([
        { nodeId: '1:1', nodeName: 'Card', property: 'Fill', styleId: 'S:a' },
        { nodeId: '1:1', nodeName: 'Card', property: 'Stroke', styleId: 'S:b' },
        { nodeId: '1:2', nodeName: 'Title', property: 'Typography', styleId: 'S:t' },
        { nodeId: '1:2', nodeName: 'Title', property: 'Effect', styleId: 'S:e' }
      ]);
    });

    test('skips empty ids, mixed values, and invisible nodes', () => {
      const usages = collectBoundStyleUsages(
        node({
          id: '0:0',
          type: 'FRAME',
          children: [
            node({ id: '1:1', fillStyleId: '' }),
            node({ id: '1:2', type: 'TEXT', textStyleId: MIXED }),
            node({ id: '1:3', visible: false, fillStyleId: 'S:x' })
          ]
        })
      );
      expect(usages).toEqual([]);
    });
  });

  describe('attributeStyles', () => {
    const infoById: Record<string, StyleInfo> = {
      'S:ds': { key: 'k-ds', name: 'AiSound/color/primary', remote: true },
      'S:foreign': { key: 'k-foreign', name: 'OtherKit/red', remote: true },
      'S:local': { key: 'k-local', name: 'my-local', remote: false }
    };
    const catalogKeys = new Set(['k-ds']);
    const usage = (styleId: string) => ({ nodeId: '1:1', nodeName: 'Card', property: 'Fill', styleId });

    test('catalog-key matches become attributions with the DS asset name', () => {
      const result = attributeStyles([usage('S:ds')], infoById, catalogKeys);
      expect(result.attributions).toEqual([
        { nodeId: '1:1', nodeName: 'Card', property: 'Fill', assetName: 'AiSound/color/primary' }
      ]);
      expect(result.violations).toEqual([]);
    });

    test('remote styles outside the catalog are flagged as foreign', () => {
      const result = attributeStyles([usage('S:foreign')], infoById, catalogKeys);
      expect(result.attributions).toEqual([]);
      expect(result.violations[0]).toMatchObject({
        property: 'Foreign library style',
        value: 'OtherKit/red'
      });
    });

    test('local and unresolvable styles are neither attributed nor flagged', () => {
      const result = attributeStyles([usage('S:local'), usage('S:unknown')], infoById, catalogKeys);
      expect(result.attributions).toEqual([]);
      expect(result.violations).toEqual([]);
    });
  });

  describe('attributeComponents', () => {
    const catalogKeys = new Set(['c-ds']);
    const instance = (overrides: Partial<InstanceComponentInfo>): InstanceComponentInfo => ({
      nodeId: '2:1',
      nodeName: 'Button',
      key: null,
      name: null,
      remote: false,
      ...overrides
    });

    test('remote instances matching the catalog are attributed by component name', () => {
      const result = attributeComponents(
        [instance({ key: 'c-ds', name: 'Button/Primary', remote: true })],
        catalogKeys
      );
      expect(result.attributions).toEqual([
        { nodeId: '2:1', nodeName: 'Button', property: 'Component', assetName: 'Button/Primary' }
      ]);
    });

    test('remote instances outside the catalog are flagged as foreign', () => {
      const result = attributeComponents(
        [instance({ key: 'c-other', name: 'Alien/Chip', remote: true })],
        catalogKeys
      );
      expect(result.violations[0]).toMatchObject({
        property: 'Foreign library component',
        value: 'Alien/Chip'
      });
    });

    test('local instances are ignored', () => {
      const result = attributeComponents([instance({ key: 'c-local', name: 'Local', remote: false })], catalogKeys);
      expect(result.attributions).toEqual([]);
      expect(result.violations).toEqual([]);
    });
  });

  describe('applyForeignViolations', () => {
    const base: ConsistencyResult = {
      score: 100,
      totalDecisions: 3,
      boundDecisions: 3,
      nodesScanned: 5,
      violations: []
    };
    const foreign = [
      { nodeId: '1:1', nodeName: 'Card', property: 'Foreign library style', value: 'OtherKit/red' }
    ];

    test('foreign findings count as off-system decisions and rescore', () => {
      const result = applyForeignViolations(base, foreign);
      expect(result.totalDecisions).toBe(4);
      expect(result.boundDecisions).toBe(3);
      expect(result.score).toBe(75);
      expect(result.violations).toHaveLength(1);
    });

    test('no foreign findings leaves the result untouched', () => {
      expect(applyForeignViolations(base, [])).toEqual(base);
    });
  });
});
