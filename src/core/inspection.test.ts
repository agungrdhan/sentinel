import { describe, expect, test } from 'vitest';
import {
  buildComponentRow,
  dedupeVariableTokens,
  effectStyleRow,
  formatVariableValue,
  groupByNamePrefix,
  paintStyleRow,
  rgbToHex,
  textStyleRow,
  variableTypeLabel
} from './inspection';

describe('inspection rows (FR-02 / AGU-6)', () => {
  describe('rgbToHex', () => {
    test('converts normalized rgb to uppercase hex', () => {
      expect(rgbToHex({ r: 0.0549, g: 0.2235, b: 0.0902 })).toBe('#0E3917');
      expect(rgbToHex({ r: 1, g: 1, b: 1 })).toBe('#FFFFFF');
      expect(rgbToHex({ r: 0, g: 0, b: 0 })).toBe('#000000');
    });

    test('appends alpha only when not fully opaque', () => {
      expect(rgbToHex({ r: 1, g: 0, b: 0, a: 0.5 })).toBe('#FF000080');
      expect(rgbToHex({ r: 1, g: 0, b: 0, a: 1 })).toBe('#FF0000');
    });
  });

  describe('formatVariableValue', () => {
    test('COLOR values render as hex with a swatch color', () => {
      const row = formatVariableValue('COLOR', { r: 0.702, g: 0.808, b: 0.549 });
      expect(row).toEqual({ value: '#B3CE8C', color: '#B3CE8C' });
    });

    test('FLOAT values render as plain numbers', () => {
      expect(formatVariableValue('FLOAT', 16)).toEqual({ value: '16' });
      expect(formatVariableValue('FLOAT', 1.5)).toEqual({ value: '1.5' });
    });

    test('STRING and BOOLEAN values render as text', () => {
      expect(formatVariableValue('STRING', 'Inter')).toEqual({ value: 'Inter' });
      expect(formatVariableValue('BOOLEAN', true)).toEqual({ value: 'true' });
    });

    test('variable aliases and unknown shapes degrade to a dash', () => {
      expect(formatVariableValue('COLOR', { type: 'VARIABLE_ALIAS', id: 'V:9' })).toEqual({
        value: '—'
      });
      expect(formatVariableValue('FLOAT', undefined)).toEqual({ value: '—' });
    });
  });

  describe('paintStyleRow', () => {
    test('single solid paint shows hex value and swatch', () => {
      const row = paintStyleRow({
        name: 'color/primary',
        paints: [{ type: 'SOLID', color: { r: 0.0549, g: 0.2235, b: 0.0902 } }]
      });
      expect(row).toEqual({
        name: 'color/primary',
        type: 'Color style',
        value: '#0E3917',
        color: '#0E3917'
      });
    });

    test('gradient and multi-fill styles are described, not dashed', () => {
      expect(
        paintStyleRow({ name: 'g', paints: [{ type: 'GRADIENT_LINEAR' }] }).value
      ).toBe('Gradient');
      expect(
        paintStyleRow({ name: 'm', paints: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, { type: 'SOLID', color: { r: 1, g: 1, b: 1 } }] }).value
      ).toBe('2 fills');
    });

    test('empty paints degrade to a dash', () => {
      expect(paintStyleRow({ name: 'e', paints: [] }).value).toBe('—');
    });
  });

  describe('textStyleRow', () => {
    test('shows family, style, and size', () => {
      const row = textStyleRow({
        name: 'type/body',
        fontName: { family: 'Inter', style: 'Semi Bold' },
        fontSize: 16
      });
      expect(row).toEqual({
        name: 'type/body',
        type: 'Text style',
        value: 'Inter Semi Bold · 16px'
      });
    });
  });

  describe('effectStyleRow', () => {
    test('single effect names its type; multiple are counted', () => {
      expect(
        effectStyleRow({ name: 'fx/shadow', effects: [{ type: 'DROP_SHADOW' }] }).value
      ).toBe('Drop shadow');
      expect(
        effectStyleRow({
          name: 'fx/stack',
          effects: [{ type: 'DROP_SHADOW' }, { type: 'LAYER_BLUR' }]
        }).value
      ).toBe('2 effects');
      expect(effectStyleRow({ name: 'fx/none', effects: [] }).value).toBe('—');
    });
  });

  describe('variableTypeLabel', () => {
    test('maps known resolved types to their DS label', () => {
      expect(variableTypeLabel('COLOR')).toBe('DS color variable');
      expect(variableTypeLabel('FLOAT')).toBe('DS number variable');
      expect(variableTypeLabel('STRING')).toBe('DS string variable');
      expect(variableTypeLabel('BOOLEAN')).toBe('DS boolean variable');
    });

    test('unknown types fall back to a generic label', () => {
      expect(variableTypeLabel('EXOTIC')).toBe('DS variable');
    });
  });

  // AGU-41: the same variable can be readable both via the REST catalog and
  // an Assets-enabled library at once - collapse those to one row.
  describe('dedupeVariableTokens', () => {
    test('keeps only the first row for a repeated variable name', () => {
      const rows = [
        { name: 'Gold', type: 'DS color variable', value: '#E9CA75', color: '#E9CA75' },
        { name: 'Gold', type: 'DS color variable', value: '#E9CA75', color: '#E9CA75' }
      ];
      expect(dedupeVariableTokens(rows)).toEqual([
        { name: 'Gold', type: 'DS color variable', value: '#E9CA75', color: '#E9CA75' }
      ]);
    });

    test('prefers a resolved value over a dash when names collide', () => {
      const rows = [
        { name: 'Brand/Primary', type: 'DS color variable', value: '—' },
        { name: 'Brand/Primary', type: 'DS color variable', value: '#E9CA75', color: '#E9CA75' }
      ];
      expect(dedupeVariableTokens(rows)).toEqual([
        { name: 'Brand/Primary', type: 'DS color variable', value: '#E9CA75', color: '#E9CA75' }
      ]);
    });

    test('non-variable rows (styles) are never deduped, even sharing a name', () => {
      const rows = [
        { name: 'Gold', type: 'Color style', value: '#E9CA75', color: '#E9CA75' },
        { name: 'Gold', type: 'Color style', value: '#E9CA75', color: '#E9CA75' }
      ];
      expect(dedupeVariableTokens(rows)).toEqual(rows);
    });

    test('preserves the original order of first occurrences', () => {
      const rows = [
        { name: 'Teal', type: 'DS color variable', value: '#00BFB3', color: '#00BFB3' },
        { name: 'Gold', type: 'DS color variable', value: '#E9CA75', color: '#E9CA75' },
        { name: 'Teal', type: 'DS color variable', value: '#00BFB3', color: '#00BFB3' }
      ];
      expect(dedupeVariableTokens(rows).map((r) => r.name)).toEqual(['Teal', 'Gold']);
    });
  });

  // AGU-44: "base/primary-selected" repeated on every row is hard to scan -
  // group by the segment before the first slash so it's shown once.
  describe('groupByNamePrefix', () => {
    test('groups items by the segment before the first slash', () => {
      const items = [
        { name: 'base/primary-selected' },
        { name: 'base/border' },
        { name: 'accent/success' }
      ];
      expect(groupByNamePrefix(items)).toEqual([
        {
          group: 'base',
          items: [
            { name: 'base/primary-selected', leafName: 'primary-selected' },
            { name: 'base/border', leafName: 'border' }
          ]
        },
        { group: 'accent', items: [{ name: 'accent/success', leafName: 'success' }] }
      ]);
    });

    test('items without a slash form one ungrouped bucket', () => {
      const items = [{ name: 'Solo' }, { name: 'base/border' }, { name: 'AlsoSolo' }];
      expect(groupByNamePrefix(items)).toEqual([
        {
          group: null,
          items: [
            { name: 'Solo', leafName: 'Solo' },
            { name: 'AlsoSolo', leafName: 'AlsoSolo' }
          ]
        },
        { group: 'base', items: [{ name: 'base/border', leafName: 'border' }] }
      ]);
    });

    test('only the first slash splits group from leaf - deeper segments stay in the leaf', () => {
      expect(groupByNamePrefix([{ name: 'Mobile/Body/Small Medium' }])).toEqual([
        { group: 'Mobile', items: [{ name: 'Mobile/Body/Small Medium', leafName: 'Body/Small Medium' }] }
      ]);
    });

    test('interleaved items for the same group still merge into one section', () => {
      const items = [{ name: 'base/a' }, { name: 'accent/x' }, { name: 'base/b' }];
      const grouped = groupByNamePrefix(items);
      expect(grouped.map((g) => g.group)).toEqual(['base', 'accent']);
      expect(grouped[0].items.map((i) => i.leafName)).toEqual(['a', 'b']);
    });

    test('preserves extra fields on each item alongside leafName', () => {
      const grouped = groupByNamePrefix([{ name: 'base/border', value: '#283037' }]);
      expect(grouped).toEqual([
        { group: 'base', items: [{ name: 'base/border', value: '#283037', leafName: 'border' }] }
      ]);
    });

    test('empty input yields no groups', () => {
      expect(groupByNamePrefix([])).toEqual([]);
    });
  });

  describe('buildComponentRow', () => {
    test('shows name, key, and formatted variant properties', () => {
      const row = buildComponentRow({
        name: 'Button',
        key: 'abc123',
        variantGroupProperties: {
          Size: { values: ['sm', 'md', 'lg'] },
          State: { values: ['default', 'hover'] }
        }
      });
      expect(row).toEqual({
        name: 'Button',
        key: 'abc123',
        variants: 'Size: sm, md, lg · State: default, hover'
      });
    });

    test('component without variants has null variants', () => {
      expect(buildComponentRow({ name: 'Icon', key: 'k1' }).variants).toBeNull();
    });
  });
});
