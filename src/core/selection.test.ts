import { describe, expect, test } from 'vitest';
import { isEvaluationTarget, listScreens } from './selection';

describe('screen selection (FR-03 / AGU-7)', () => {
  describe('isEvaluationTarget', () => {
    test('top-level frames, components, and sections qualify', () => {
      expect(isEvaluationTarget({ type: 'FRAME', parentType: 'PAGE' })).toBe(true);
      expect(isEvaluationTarget({ type: 'COMPONENT', parentType: 'PAGE' })).toBe(true);
      expect(isEvaluationTarget({ type: 'COMPONENT_SET', parentType: 'PAGE' })).toBe(true);
      expect(isEvaluationTarget({ type: 'SECTION', parentType: 'PAGE' })).toBe(true);
    });

    test('frames nested inside sections still qualify', () => {
      expect(isEvaluationTarget({ type: 'FRAME', parentType: 'SECTION' })).toBe(true);
    });

    test('nested frames and non-frame nodes do not qualify', () => {
      expect(isEvaluationTarget({ type: 'FRAME', parentType: 'FRAME' })).toBe(false);
      expect(isEvaluationTarget({ type: 'TEXT', parentType: 'PAGE' })).toBe(false);
      expect(isEvaluationTarget({ type: 'GROUP', parentType: 'PAGE' })).toBe(false);
      expect(isEvaluationTarget({ type: 'FRAME' })).toBe(false);
    });
  });

  describe('listScreens', () => {
    test('keeps only evaluable page children, preserving order', () => {
      const screens = listScreens([
        { id: '1:1', name: 'Checkout', type: 'FRAME' },
        { id: '1:2', name: 'Note', type: 'TEXT' },
        { id: '1:3', name: 'Home', type: 'FRAME' },
        { id: '1:4', name: 'Flows', type: 'SECTION' }
      ]);
      expect(screens).toEqual([
        { id: '1:1', name: 'Checkout' },
        { id: '1:3', name: 'Home' },
        { id: '1:4', name: 'Flows' }
      ]);
    });

    test('empty page yields no screens', () => {
      expect(listScreens([])).toEqual([]);
    });
  });
});
