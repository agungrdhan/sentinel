import { describe, expect, test } from 'vitest';
import {
  buildHeuristicPrompt,
  computeUHS,
  HEURISTICS,
  parseHeuristicResponse
} from './heuristics';

const fullResponse = (overrides: Record<string, unknown>[] = []) => {
  const items = HEURISTICS.map((h) => ({
    id: h.id,
    severity: 0,
    finding: '',
    recommendation: ''
  }));
  for (const override of overrides) {
    const index = items.findIndex((i) => i.id === override.id);
    items[index] = { ...items[index], ...override };
  }
  return JSON.stringify({ heuristics: items });
};

describe('heuristics (FR-07 / AGU-11, per standards/Heuristic-Evaluation-AI-Guidelines.md)', () => {
  test('defines all ten Nielsen heuristics H1–H10', () => {
    expect(HEURISTICS).toHaveLength(10);
    expect(HEURISTICS[0]).toEqual({ id: 'H1', title: 'Visibility of System Status' });
    expect(HEURISTICS[9]).toEqual({ id: 'H10', title: 'Help and Documentation' });
  });

  describe('buildHeuristicPrompt', () => {
    test('includes every heuristic, the severity scale, and the JSON contract', () => {
      const prompt = buildHeuristicPrompt();
      for (const h of HEURISTICS) expect(prompt).toContain(`${h.id}: ${h.title}`);
      expect(prompt).toContain('0');
      expect(prompt).toContain('4');
      expect(prompt).toContain('JSON');
    });

    // AGU-17: the rubric must teach control-level feedback and affordance —
    // the blind spot that let our own dead-looking buttons pass review.
    test('H1 marker demands immediate, control-level feedback for user actions', () => {
      const prompt = buildHeuristicPrompt();
      expect(prompt).toMatch(/immediate .*feedback|feedback .*every user action/i);
      expect(prompt).toMatch(/pressed|hover/i);
    });

    test('H4 marker demands that interactive elements look interactive (affordance)', () => {
      const prompt = buildHeuristicPrompt();
      expect(prompt).toMatch(/affordance/i);
      expect(prompt).toMatch(/look (clickable|interactive|pressable)/i);
    });
  });

  describe('computeUHS (penalty-weighted, min 0)', () => {
    test('no violations scores 100', () => {
      expect(computeUHS([])).toBe(100);
      expect(computeUHS([{ severity: 0 }])).toBe(100);
    });

    test('applies the standard weights: 1→2, 2→5, 3→15, 4→35', () => {
      expect(computeUHS([{ severity: 1 }])).toBe(98);
      expect(computeUHS([{ severity: 2 }])).toBe(95);
      expect(computeUHS([{ severity: 3 }])).toBe(85);
      expect(computeUHS([{ severity: 4 }])).toBe(65);
      expect(computeUHS([{ severity: 3 }, { severity: 2 }, { severity: 1 }])).toBe(78);
    });

    test('is bounded at 0', () => {
      expect(computeUHS([{ severity: 4 }, { severity: 4 }, { severity: 4 }])).toBe(0);
    });
  });

  describe('parseHeuristicResponse', () => {
    test('parses a clean JSON response with all ten heuristics', () => {
      const result = parseHeuristicResponse(
        fullResponse([{ id: 'H1', severity: 3, finding: 'No loading state', recommendation: 'Add one' }])
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.evaluation.heuristics).toHaveLength(10);
      expect(result.evaluation.heuristics[0]).toMatchObject({
        id: 'H1',
        title: 'Visibility of System Status',
        severity: 3,
        finding: 'No loading state',
        recommendation: 'Add one'
      });
      expect(result.evaluation.uhs).toBe(85);
    });

    test('strips markdown code fences before parsing', () => {
      const result = parseHeuristicResponse('```json\n' + fullResponse() + '\n```');
      expect(result.ok).toBe(true);
    });

    test('clamps out-of-range severities into 0–4', () => {
      const result = parseHeuristicResponse(fullResponse([{ id: 'H2', severity: 9 }]));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.evaluation.heuristics[1].severity).toBe(4);
    });

    test('missing heuristics or unparseable text fail with an error', () => {
      expect(parseHeuristicResponse('not json at all').ok).toBe(false);
      expect(parseHeuristicResponse('{"heuristics": []}').ok).toBe(false);
    });
  });
});
