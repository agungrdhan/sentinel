/**
 * FR-07 (AGU-11): Nielsen-10 heuristic evaluation, per
 * standards/Heuristic-Evaluation-AI-Guidelines.md. The AI scores severity;
 * the UHS math stays deterministic on our side.
 */

export interface Heuristic {
  id: string;
  title: string;
}

export const HEURISTICS: Heuristic[] = [
  { id: 'H1', title: 'Visibility of System Status' },
  { id: 'H2', title: 'Match Between System and the Real World' },
  { id: 'H3', title: 'User Control and Freedom' },
  { id: 'H4', title: 'Consistency and Standards' },
  { id: 'H5', title: 'Error Prevention' },
  { id: 'H6', title: 'Recognition Rather Than Recall' },
  { id: 'H7', title: 'Flexibility and Efficiency of Use' },
  { id: 'H8', title: 'Aesthetic and Minimalist Design' },
  { id: 'H9', title: 'Help Users Recognize, Diagnose, and Recover from Errors' },
  { id: 'H10', title: 'Help and Documentation' }
];

const MARKERS: Record<string, string> = {
  // H1/H4 carry control-level cues (AGU-17): a static screen can still reveal
  // whether actions get immediate visible feedback (pressed/hover treatments,
  // per-action status) and whether controls afford interaction at all.
  H1: 'active navigation states, loading indicators, progress bars, status badges; immediate visible feedback for every user action — pressed/hover state treatments, per-action confirmations, and a perceivable response when a click changes nothing on screen',
  H2: 'plain-language microcopy, recognizable icons, logical sequence layout',
  H3: 'visible close buttons on modals, Cancel triggers, back buttons, undo/redo',
  H4: 'consistent primary-action placement, typography hierarchy, uniform components; affordance — interactive elements must look clickable (buttons visually distinct from static chips or labels, consistent interactive styling)',
  H5: 'disabled submit until valid, inline validation, warnings before destructive actions',
  H6: 'visible filters, field placeholders, history chips, contextual tooltips',
  H7: 'shortcuts, bulk actions, favorites, templates, configurable views',
  H8: 'balanced signal-to-noise, generous whitespace, clear visual hierarchy',
  H9: 'high-contrast inline error boxes explaining why it failed and how to fix it',
  H10: 'help widgets, Learn More links, onboarding cues, searchable help'
};

/** The severity → penalty weights from the standard's UHS formula. */
const SEVERITY_WEIGHTS: Record<number, number> = { 0: 0, 1: 2, 2: 5, 3: 15, 4: 35 };

export function buildHeuristicPrompt(): string {
  const heuristicList = HEURISTICS.map((h) => `- ${h.id}: ${h.title} — look for: ${MARKERS[h.id]}.`).join(
    '\n'
  );
  return `You are a senior UI/UX auditor performing an automated heuristic evaluation of the attached screen design against Jakob Nielsen's 10 usability heuristics.

Heuristics to evaluate:
${heuristicList}

Severity scale (Nielsen): 0 = no usability problem, 1 = cosmetic, 2 = minor, 3 = major (heavily impairs task completion), 4 = usability catastrophe.

For each heuristic, judge only what is visible in this static screen. Where severity is 0, leave finding and recommendation empty. Where severity is 1-4, describe the observed friction objectively and give one clear, measurable recommendation.

Respond with ONLY this JSON (no prose, no markdown fences):
{"heuristics":[{"id":"H1","severity":0,"finding":"","recommendation":""}, ... one entry per heuristic H1 through H10 ...]}`;
}

/** UHS = 100 − Σ weight(severity), bounded at 0. */
export function computeUHS(violations: ReadonlyArray<{ severity: number }>): number {
  const penalty = violations.reduce(
    (sum, violation) => sum + (SEVERITY_WEIGHTS[violation.severity] ?? 0),
    0
  );
  return Math.max(0, 100 - penalty);
}

export interface HeuristicScore {
  id: string;
  title: string;
  severity: number;
  finding: string;
  recommendation: string;
}

export interface HeuristicEvaluation {
  heuristics: HeuristicScore[];
  uhs: number;
}

export type ParseResult =
  | { ok: true; evaluation: HeuristicEvaluation }
  | { ok: false; error: string };

const clampSeverity = (value: unknown): number => {
  const n = typeof value === 'number' ? Math.round(value) : 0;
  return Math.min(4, Math.max(0, n));
};

/** Parse the model's JSON, tolerating code fences; require all ten scores. */
export function parseHeuristicResponse(text: string): ParseResult {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: 'The AI response was not valid JSON.' };
  }

  const items = (parsed as { heuristics?: unknown }).heuristics;
  if (!Array.isArray(items)) {
    return { ok: false, error: 'The AI response was missing the heuristics list.' };
  }

  const scores: HeuristicScore[] = [];
  for (const heuristic of HEURISTICS) {
    const item = items.find(
      (i) => typeof i === 'object' && i !== null && (i as { id?: unknown }).id === heuristic.id
    ) as { severity?: unknown; finding?: unknown; recommendation?: unknown } | undefined;
    if (!item) {
      return { ok: false, error: `The AI response was missing ${heuristic.id}.` };
    }
    scores.push({
      id: heuristic.id,
      title: heuristic.title,
      severity: clampSeverity(item.severity),
      finding: typeof item.finding === 'string' ? item.finding : '',
      recommendation: typeof item.recommendation === 'string' ? item.recommendation : ''
    });
  }

  return { ok: true, evaluation: { heuristics: scores, uhs: computeUHS(scores) } };
}
