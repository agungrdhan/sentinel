import { describe, expect, test } from 'vitest';
import { recommendAll, recommendForViolation, type DsIndex } from './recommendations';
import type { Violation } from './types';

const ds: DsIndex = {
  colors: [
    { name: 'color/primary', hex: '#0E3917' },
    { name: 'color/accent', hex: '#B3CE8C' },
    { name: 'color/text', hex: '#F0F0F0' }
  ],
  numbers: [
    { name: 'space/2', value: 8 },
    { name: 'space/3', value: 12 },
    { name: 'space/4', value: 16 },
    { name: 'radius/md', value: 10 }
  ],
  components: [{ name: 'Button/Primary' }, { name: 'Card' }, { name: 'Input/Text' }],
  textStyles: [{ name: 'type/body' }, { name: 'type/heading' }]
};

const violation = (overrides: Partial<Violation>): Violation => ({
  nodeId: '1:1',
  nodeName: 'Node',
  property: 'Fill',
  ...overrides
});

describe('recommendForViolation (FR-05 / AGU-9)', () => {
  test('raw color close to a token recommends that token', () => {
    const rec = recommendForViolation(violation({ property: 'Fill', value: '#10391A' }), ds);
    expect(rec).toContain('color/primary');
    expect(rec).toContain('#0E3917');
  });

  test('exact color match recommends the token', () => {
    const rec = recommendForViolation(violation({ property: 'Stroke', value: '#B3CE8C' }), ds);
    expect(rec).toContain('color/accent');
  });

  test('a color far from every token yields no match', () => {
    expect(recommendForViolation(violation({ property: 'Fill', value: '#FF00FF' }), ds)).toBeNull();
  });

  test('raw spacing near a number token recommends it', () => {
    const rec = recommendForViolation(violation({ property: 'Item spacing', value: 13 }), ds);
    expect(rec).toContain('space/3');
    expect(rec).toContain('12');
  });

  test('spacing far from every token yields no match', () => {
    expect(
      recommendForViolation(violation({ property: 'Padding left', value: 23 }), ds)
    ).toBeNull();
  });

  test('raw corner radius matches number tokens too', () => {
    const rec = recommendForViolation(violation({ property: 'Corner radius', value: 10 }), ds);
    expect(rec).toContain('radius/md');
  });

  test('detached component recommends the closest component by name', () => {
    const rec = recommendForViolation(
      violation({ property: 'Detached component', nodeName: 'Button Primary' }),
      ds
    );
    expect(rec).toContain('Button/Primary');
  });

  test('detached component with an unrelated name yields no match', () => {
    expect(
      recommendForViolation(
        violation({ property: 'Detached component', nodeName: 'Hero illustration' }),
        ds
      )
    ).toBeNull();
  });

  test('typography violations suggest the closest text style by node name', () => {
    const rec = recommendForViolation(
      violation({ property: 'Typography', nodeName: 'Body copy' }),
      ds
    );
    expect(rec).toContain('type/body');
  });

  // P2 FR-13: foreign-library findings recommend the closest DS equivalent.
  test('foreign library style recommends the closest DS style/color by name', () => {
    const rec = recommendForViolation(
      violation({ property: 'Foreign library style', value: 'OtherKit/type/body' }),
      ds
    );
    expect(rec).toContain('type/body');
  });

  test('foreign library component recommends the closest DS component by name', () => {
    const rec = recommendForViolation(
      violation({ property: 'Foreign library component', value: 'Alien/Button/Primary' }),
      ds
    );
    expect(rec).toContain('Button/Primary');
  });

  test('foreign assets with no close DS equivalent yield no match', () => {
    expect(
      recommendForViolation(
        violation({ property: 'Foreign library component', value: 'Zorb/Quantum-Flux' }),
        ds
      )
    ).toBeNull();
  });

  test('violations without a comparable value yield no match', () => {
    expect(recommendForViolation(violation({ property: 'Fill' }), ds)).toBeNull();
    expect(recommendForViolation(violation({ property: 'Effect' }), ds)).toBeNull();
  });

  test('recommendAll attaches a recommendation (or honest null) to every violation', () => {
    const augmented = recommendAll(
      [
        violation({ property: 'Fill', value: '#0E3917' }),
        violation({ property: 'Fill', value: '#FF00FF' })
      ],
      ds
    );
    expect(augmented[0].recommendation).toContain('color/primary');
    expect(augmented[1].recommendation).toBeNull();
  });

  test('an empty design system never forces a suggestion', () => {
    const empty: DsIndex = { colors: [], numbers: [], components: [], textStyles: [] };
    expect(recommendForViolation(violation({ property: 'Fill', value: '#0E3917' }), empty)).toBeNull();
  });
});
