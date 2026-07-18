import { describe, expect, test } from 'vitest';
import {
  buildComponentRow,
  catalogStyleValue,
  dedupeVariableTokens,
  effectStyleRow,
  formatTypography,
  formatVariableValue,
  groupByNamePath,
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

    // AGU-49: alpha reads as "hex | percent", not trailing hex bytes; the
    // swatch keeps the 8-digit form so the chip renders the transparency.
    test('COLOR values with alpha render as "hex | percent"', () => {
      const row = formatVariableValue('COLOR', { r: 0.0157, g: 0.0235, b: 0.0314, a: 0.5 });
      expect(row).toEqual({ value: '#040608 | 50%', color: '#04060880' });
    });

    test('a fully opaque explicit alpha stays a plain 6-digit hex', () => {
      expect(formatVariableValue('COLOR', { r: 1, g: 0, b: 0, a: 1 })).toEqual({
        value: '#FF0000',
        color: '#FF0000'
      });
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

    // AGU-50: gradients get a real gradient swatch and their stop colors.
    test('gradient styles render stop hexes and a css-gradient swatch', () => {
      const row = paintStyleRow({
        name: 'g',
        paints: [
          {
            type: 'GRADIENT_LINEAR',
            gradientStops: [
              { color: { r: 0.9647, g: 0.6627, b: 0.0039 }, position: 0 },
              { color: { r: 1, g: 0.8275, b: 0.3059 }, position: 1 }
            ]
          }
        ]
      });
      expect(row.value).toBe('#F6A901 → #FFD34E');
      expect(row.color).toBe('linear-gradient(135deg, #F6A901 0%, #FFD34E 100%)');
    });

    test('angular gradients map to conic; many stops summarize', () => {
      const stops = [0, 0.25, 0.5, 1].map((position) => ({ color: { r: 0, g: 0, b: 0 }, position }));
      const row = paintStyleRow({ name: 'a', paints: [{ type: 'GRADIENT_ANGULAR', gradientStops: stops }] });
      expect(row.value).toBe('Gradient · 4 stops');
      expect(row.color).toContain('conic-gradient(');
    });

    test('solid paints with opacity follow the "hex | percent" format', () => {
      const row = paintStyleRow({
        name: 's',
        paints: [{ type: 'SOLID', color: { r: 0.0157, g: 0.0235, b: 0.0314 }, opacity: 0.5 }]
      });
      expect(row).toMatchObject({ value: '#040608 | 50%', color: '#04060880' });
    });

    test('multi-fill styles are described, not dashed', () => {
      expect(
        paintStyleRow({ name: 'm', paints: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, { type: 'SOLID', color: { r: 1, g: 1, b: 1 } }] }).value
      ).toBe('2 fills');
    });

    test('empty paints degrade to a dash', () => {
      expect(paintStyleRow({ name: 'e', paints: [] }).value).toBe('—');
    });
  });

  describe('formatTypography', () => {
    test('px line height renders as size/lineHeight', () => {
      expect(formatTypography(48, { unit: 'PIXELS', value: 100 })).toBe('48/100');
    });

    test('percent line height keeps the % marker', () => {
      expect(formatTypography(48, { unit: 'PERCENT', value: 150 })).toBe('48/150%');
    });

    test('auto line height reads as Auto', () => {
      expect(formatTypography(48, { unit: 'AUTO' })).toBe('48/Auto');
    });

    test('fractional values round off float noise', () => {
      expect(formatTypography(15.999999999999998, { unit: 'PIXELS', value: 19.200000000000003 })).toBe(
        '16/19.2'
      );
    });
  });

  // AGU-47: catalog rows show what helps a designer verify - typography for
  // text, the owner-written description for grids, nothing for effects.
  describe('catalogStyleValue', () => {
    test('text styles render enriched typography, dash when unimported', () => {
      expect(
        catalogStyleValue({ key: 'k1234567', styleType: 'TEXT', fontSize: 48, lineHeight: { unit: 'PIXELS', value: 100 } })
      ).toEqual({ value: '48/100' });
      expect(catalogStyleValue({ key: 'k1234567', styleType: 'TEXT' })).toEqual({ value: '—' });
    });

    test('grid styles render the style description, dash when absent', () => {
      expect(
        catalogStyleValue({ key: 'k1234567', styleType: 'GRID', description: '4 columns, 16px gutter' })
      ).toEqual({ value: '4 columns, 16px gutter' });
      expect(catalogStyleValue({ key: 'k1234567', styleType: 'GRID' })).toEqual({ value: '—' });
    });

    test('effect styles render a dash, never the key', () => {
      expect(
        catalogStyleValue({ key: 'k1234567', styleType: 'EFFECT', description: 'Soft shadow' })
      ).toEqual({ value: '—' });
    });

    // AGU-50: enriched fills render like local color styles - solid hex or
    // a gradient swatch; only unimported fills fall back to the short key.
    test('fill styles with imported paints render color values', () => {
      expect(
        catalogStyleValue({
          key: 'k1234567',
          styleType: 'FILL',
          paints: [{ type: 'SOLID', color: { r: 0.0549, g: 0.2235, b: 0.0902 } }]
        })
      ).toEqual({ value: '#0E3917', color: '#0E3917' });
      expect(
        catalogStyleValue({
          key: 'k1234567',
          styleType: 'FILL',
          paints: [
            {
              type: 'GRADIENT_LINEAR',
              gradientStops: [
                { color: { r: 0, g: 0, b: 0 }, position: 0 },
                { color: { r: 1, g: 1, b: 1 }, position: 1 }
              ]
            }
          ]
        })
      ).toEqual({
        value: '#000000 → #FFFFFF',
        color: 'linear-gradient(135deg, #000000 0%, #FFFFFF 100%)'
      });
    });

    test('unimported fill styles keep the short key', () => {
      expect(catalogStyleValue({ key: 'k1234567', styleType: 'FILL' })).toEqual({ value: 'k1234567' });
    });
  });

  describe('textStyleRow', () => {
    test('shows family, style, and size/line-height', () => {
      const row = textStyleRow({
        name: 'type/body',
        fontName: { family: 'Inter', style: 'Semi Bold' },
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 }
      });
      expect(row).toEqual({
        name: 'type/body',
        type: 'Text style',
        value: 'Inter Semi Bold · 16/24'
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

  // AGU-44: "Mobile/Label/L" left a residual slash ("Label/L") under a
  // single-level split - group recursively so every segment nests, and
  // flatten to depth-tagged rows the UI can indent directly.
  describe('groupByNamePath', () => {
    test('fully nests multi-segment names - no leaf keeps a slash', () => {
      const items = [{ name: 'Mobile/Label/L' }, { name: 'Mobile/Label/S' }, { name: 'Mobile/Heading/H1' }];
      expect(groupByNamePath(items)).toEqual([
        { kind: 'group', label: 'Mobile', depth: 0 },
        { kind: 'group', label: 'Label', depth: 1 },
        { kind: 'leaf', item: { name: 'Mobile/Label/L' }, leafName: 'L', depth: 2 },
        { kind: 'leaf', item: { name: 'Mobile/Label/S' }, leafName: 'S', depth: 2 },
        { kind: 'group', label: 'Heading', depth: 1 },
        { kind: 'leaf', item: { name: 'Mobile/Heading/H1' }, leafName: 'H1', depth: 2 }
      ]);
    });

    test('two-segment names still produce exactly one group and one leaf', () => {
      const items = [{ name: 'base/primary-selected' }, { name: 'base/border' }];
      expect(groupByNamePath(items)).toEqual([
        { kind: 'group', label: 'base', depth: 0 },
        { kind: 'leaf', item: { name: 'base/primary-selected' }, leafName: 'primary-selected', depth: 1 },
        { kind: 'leaf', item: { name: 'base/border' }, leafName: 'border', depth: 1 }
      ]);
    });

    test('names without a slash render as plain depth-0 leaves, no group wrapper', () => {
      expect(groupByNamePath([{ name: 'Solo' }])).toEqual([
        { kind: 'leaf', item: { name: 'Solo' }, leafName: 'Solo', depth: 0 }
      ]);
    });

    test('a group and a flat leaf can sit side by side at the root, in encounter order', () => {
      const items = [{ name: 'Solo' }, { name: 'base/border' }];
      expect(groupByNamePath(items).map((r) => (r.kind === 'group' ? r.label : r.leafName))).toEqual([
        'Solo',
        'base',
        'border'
      ]);
    });

    test('same-path items merge into one section at every level, even when interleaved', () => {
      const items = [
        { name: 'Mobile/Label/L' },
        { name: 'Mobile/Heading/H1' },
        { name: 'Mobile/Label/S' }
      ];
      const rows = groupByNamePath(items);
      // Exactly one "Mobile" group and one "Label" subgroup, not two of either.
      expect(rows.filter((r) => r.kind === 'group' && r.label === 'Mobile')).toHaveLength(1);
      expect(rows.filter((r) => r.kind === 'group' && r.label === 'Label')).toHaveLength(1);
      // Label's two leaves (L, S) land together, not split across the interleaving Heading group.
      const labelIndex = rows.findIndex((r) => r.kind === 'group' && r.label === 'Label');
      const headingIndex = rows.findIndex((r) => r.kind === 'group' && r.label === 'Heading');
      expect(rows.slice(labelIndex + 1, headingIndex).map((r) => (r.kind === 'leaf' ? r.leafName : null))).toEqual([
        'L',
        'S'
      ]);
    });

    test('preserves extra fields on each leaf item alongside leafName', () => {
      const rows = groupByNamePath([{ name: 'base/border', value: '#283037' }]);
      expect(rows[1]).toEqual({
        kind: 'leaf',
        item: { name: 'base/border', value: '#283037' },
        leafName: 'border',
        depth: 1
      });
    });

    test('empty input yields no rows', () => {
      expect(groupByNamePath([])).toEqual([]);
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
