import { describe, expect, test } from 'vitest';
import {
  buildComponentRow,
  effectStyleRow,
  formatVariableValue,
  paintStyleRow,
  rgbToHex,
  textStyleRow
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
