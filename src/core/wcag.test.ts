import { describe, expect, test } from 'vitest';
import { contrastRatio, requiredContrastRatio, scanWcag } from './wcag';
import { MIXED, type ScannableNode } from './types';

const WHITE = { r: 1, g: 1, b: 1 };
const BLACK = { r: 0, g: 0, b: 0 };
const GRAY = { r: 0.6, g: 0.6, b: 0.6 };

const solid = (color: { r: number; g: number; b: number }) => [{ type: 'SOLID', color }];

const node = (overrides: Partial<ScannableNode> = {}): ScannableNode => ({
  id: '1:1',
  name: 'Node',
  type: 'RECTANGLE',
  ...overrides
});

const screen = (children: ScannableNode[], overrides: Partial<ScannableNode> = {}): ScannableNode =>
  node({ id: '0:0', name: 'Screen', type: 'FRAME', fills: solid(WHITE), children, ...overrides });

const text = (overrides: Partial<ScannableNode> = {}): ScannableNode =>
  node({ id: '2:1', name: 'Label', type: 'TEXT', fontSize: 16, fontWeight: 400, ...overrides });

describe('WCAG 2.2 checks (FR-06 / AGU-10)', () => {
  describe('contrastRatio', () => {
    test('black on white is 21:1; identical colors are 1:1', () => {
      expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 0);
      expect(contrastRatio(WHITE, WHITE)).toBeCloseTo(1, 5);
    });

    test('is symmetric', () => {
      expect(contrastRatio(GRAY, WHITE)).toBeCloseTo(contrastRatio(WHITE, GRAY), 5);
    });
  });

  describe('requiredContrastRatio', () => {
    test('normal text needs 4.5:1', () => {
      expect(requiredContrastRatio(16, 400)).toBe(4.5);
      expect(requiredContrastRatio(18, 400)).toBe(4.5);
    });

    test('large text (≥24px, or ≥18.66px bold) needs 3:1', () => {
      expect(requiredContrastRatio(24, 400)).toBe(3);
      expect(requiredContrastRatio(19, 700)).toBe(3);
      expect(requiredContrastRatio(19, 400)).toBe(4.5);
    });
  });

  describe('scanWcag: contrast', () => {
    test('low-contrast text is listed with measured ratio, required ratio, and a fix', () => {
      const result = scanWcag(screen([text({ fills: solid(GRAY) })]));

      expect(result.issues).toHaveLength(1);
      const issue = result.issues[0];
      expect(issue).toMatchObject({ nodeName: 'Label', check: 'contrast', required: '4.5:1' });
      expect(issue.measured).toMatch(/^\d+(\.\d+)?:1$/);
      expect(parseFloat(issue.measured!)).toBeLessThan(4.5);
      expect(issue.fix.length).toBeGreaterThan(0);
    });

    test('high-contrast text passes', () => {
      const result = scanWcag(screen([text({ fills: solid(BLACK) })]));
      expect(result.issues).toHaveLength(0);
      expect(result.passedChecks).toBeGreaterThan(0);
    });

    // AGU-63: text often sits ON an overlapping sibling shape (an ellipse
    // can't have children) - the background must come from the topmost
    // painted region under the text, not just the ancestor chain.
    test('text over an overlapping sibling shape is checked against that shape', () => {
      const TEAL = { r: 0.24, g: 0.76, b: 0.71 };
      const result = scanWcag(
        screen(
          [
            node({
              id: '5:1',
              name: 'Bubble',
              type: 'ELLIPSE',
              fills: solid(TEAL),
              absoluteBox: { x: 100, y: 100, width: 200, height: 120 }
            }),
            text({
              fills: solid(GRAY),
              absoluteBox: { x: 150, y: 140, width: 100, height: 20 }
            })
          ],
          { fills: solid(BLACK), absoluteBox: { x: 0, y: 0, width: 400, height: 800 } }
        )
      );
      // Gray on teal fails; against the black frame it would have passed.
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0]).toMatchObject({ check: 'contrast' });
    });

    test('text outside any sibling shape falls back to the ancestor background', () => {
      const TEAL = { r: 0.24, g: 0.76, b: 0.71 };
      const result = scanWcag(
        screen(
          [
            node({
              id: '5:2',
              name: 'Bubble',
              type: 'ELLIPSE',
              fills: solid(TEAL),
              absoluteBox: { x: 100, y: 100, width: 200, height: 120 }
            }),
            text({
              fills: solid(WHITE),
              absoluteBox: { x: 10, y: 700, width: 100, height: 20 }
            })
          ],
          { fills: solid(BLACK), absoluteBox: { x: 0, y: 0, width: 400, height: 800 } }
        )
      );
      // White on the black frame passes; teal never applies.
      expect(result.issues).toHaveLength(0);
    });

    test('background comes from the nearest filled ancestor', () => {
      const result = scanWcag(
        screen([
          node({
            id: '3:1',
            name: 'Dark card',
            type: 'FRAME',
            fills: solid(BLACK),
            children: [text({ fills: solid(WHITE) })]
          })
        ])
      );
      expect(result.issues).toHaveLength(0);
    });

    test('text without a resolvable pair skips the contrast check (size still checked)', () => {
      const noBg = scanWcag(node({ type: 'FRAME', children: [text({ fills: solid(GRAY) })] }));
      expect(noBg.issues.filter((i) => i.check === 'contrast')).toHaveLength(0);
      expect(noBg.totalChecks).toBe(1); // the text-size check

      const mixedSize = scanWcag(screen([text({ fills: solid(GRAY), fontSize: MIXED })]));
      expect(mixedSize.totalChecks).toBe(0);
    });
  });

  // AGU-60: two tiers - <24px fails WCAG 2.2 AA (SC 2.5.8) and lowers the
  // score; 24-43px meets AA but earns a non-scoring advisory pointing at
  // the 44px best practice (WCAG AAA 2.5.5 / Apple HIG).
  describe('scanWcag: touch targets', () => {
    test('interactive element under 24px fails AA and lowers the score', () => {
      const result = scanWcag(
        screen([
          node({ id: '4:1', name: 'Pay now button', hasReactions: true, width: 120, height: 20 })
        ])
      );
      expect(result.issues[0]).toMatchObject({
        check: 'target-size',
        measured: '120×20px',
        required: '24×24px'
      });
      expect(result.issues[0].advisory).toBeUndefined();
      expect(result.issues[0].fix).toContain('2.5.8');
      expect(result.score).toBeLessThan(100);
    });

    test('24-43px targets meet AA: advisory only, score untouched', () => {
      const result = scanWcag(
        screen([node({ id: '4:2', name: 'Close btn', width: 32, height: 32 })])
      );
      expect(result.score).toBe(100);
      expect(result.issues[0]).toMatchObject({
        check: 'target-size',
        advisory: true,
        measured: '32×32px',
        required: '44×44px'
      });
      expect(result.issues[0].fix).toContain('2.5.5');
    });

    test('interactive naming counts as interactive even without reactions', () => {
      const result = scanWcag(screen([node({ id: '4:5', name: 'Close btn', width: 20, height: 20 })]));
      expect(result.issues[0]).toMatchObject({ check: 'target-size', required: '24×24px' });
    });

    test('non-interactive small nodes and ≥44px targets are not flagged', () => {
      const result = scanWcag(
        screen([
          node({ id: '4:3', name: 'Divider', width: 300, height: 1 }),
          node({ id: '4:4', name: 'Submit button', hasReactions: true, width: 200, height: 48 })
        ])
      );
      expect(result.issues).toHaveLength(0);
    });
  });

  describe('scanWcag: text size', () => {
    test('text below 12px is flagged', () => {
      const result = scanWcag(screen([text({ fills: solid(BLACK), fontSize: 9 })]));
      expect(result.issues.map((i) => i.check)).toContain('text-size');
    });
  });

  describe('scanWcag: score', () => {
    test('score is passed / total as a whole percent; empty screens score 100', () => {
      const result = scanWcag(
        screen([
          text({ id: 't1', fills: solid(BLACK) }),
          text({ id: 't2', fills: solid(GRAY) })
        ])
      );
      // Each text yields a contrast check and a text-size check.
      expect(result.totalChecks).toBe(4);
      expect(result.passedChecks).toBe(3);
      expect(result.score).toBe(75);

      expect(scanWcag(node({ type: 'FRAME' })).score).toBe(100);
    });

    test('invisible nodes are skipped', () => {
      const result = scanWcag(screen([text({ visible: false, fills: solid(GRAY) })]));
      expect(result.totalChecks).toBe(0);
    });
  });
});
