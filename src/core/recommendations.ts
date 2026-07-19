import type { Violation } from './types';

/**
 * FR-05 (AGU-9): recommend the nearest design-system match for a flagged
 * raw value or detached component, by value/name proximity. When nothing
 * is reasonably close, return null - the UI says so instead of forcing
 * a suggestion.
 */

export interface DsIndex {
  colors: { name: string; hex: string }[];
  numbers: { name: string; value: number }[];
  components: { name: string }[];
  textStyles: { name: string }[];
}

/** Euclidean RGB distance below this (0–441 scale) counts as "close". */
const COLOR_DISTANCE_MAX = 90;
/** Numeric tokens within ±4px count as "close". */
const NUMBER_DISTANCE_MAX = 4;
/** Name similarity (0–1) at or above this counts as "close". */
const NAME_SIMILARITY_MIN = 0.45;

const hexToRgb = (hex: string): [number, number, number] | null => {
  const match = /^#?([0-9a-f]{6})/i.exec(hex.trim());
  if (!match) return null;
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
};

const colorDistance = (a: string, b: string): number | null => {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return null;
  return Math.sqrt((ra[0] - rb[0]) ** 2 + (ra[1] - rb[1]) ** 2 + (ra[2] - rb[2]) ** 2);
};

const tokenize = (name: string): string[] =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);

/** Token-overlap similarity between two names (0–1). */
const nameSimilarity = (a: string, b: string): number => {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const setB = new Set(tb);
  const overlap = ta.filter((t) => setB.has(t)).length;
  return overlap / Math.max(ta.length, tb.length);
};

function nearestColor(hex: string, ds: DsIndex): string | null {
  let best: { name: string; hex: string } | null = null;
  let bestDistance = Infinity;
  for (const token of ds.colors) {
    const distance = colorDistance(hex, token.hex);
    if (distance !== null && distance < bestDistance) {
      bestDistance = distance;
      best = token;
    }
  }
  return best && bestDistance <= COLOR_DISTANCE_MAX ? `Use ${best.name} (${best.hex})` : null;
}

function nearestNumber(value: number, ds: DsIndex): string | null {
  let best: { name: string; value: number } | null = null;
  let bestDistance = Infinity;
  for (const token of ds.numbers) {
    const distance = Math.abs(token.value - value);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = token;
    }
  }
  return best && bestDistance <= NUMBER_DISTANCE_MAX ? `Use ${best.name} (${best.value})` : null;
}

function nearestByName(
  nodeName: string,
  candidates: { name: string }[],
  phrase: (name: string) => string
): string | null {
  let best: string | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const score = nameSimilarity(nodeName, candidate.name);
    if (score > bestScore) {
      bestScore = score;
      best = candidate.name;
    }
  }
  return best && bestScore >= NAME_SIMILARITY_MIN ? phrase(best) : null;
}

export function recommendForViolation(violation: Violation, ds: DsIndex): string | null {
  switch (violation.property) {
    case 'Fill':
    case 'Stroke':
      return typeof violation.value === 'string' ? nearestColor(violation.value, ds) : null;
    case 'Corner radius':
    case 'Item spacing':
    case 'Padding left':
    case 'Padding right':
    case 'Padding top':
    case 'Padding bottom':
      return typeof violation.value === 'number' ? nearestNumber(violation.value, ds) : null;
    case 'Detached component':
      return nearestByName(violation.nodeName, ds.components, (name) => `Re-attach ${name} from your library`);
    case 'Typography':
      return nearestByName(violation.nodeName, ds.textStyles, (name) => `Apply the ${name} text style`);
    // P2 FR-13: foreign-library assets - suggest the DS equivalent by name.
    case 'Foreign library style':
      return typeof violation.value === 'string'
        ? nearestByName(violation.value, [...ds.colors, ...ds.textStyles], (name) => `Use ${name} from your design system`)
        : null;
    case 'Foreign library component':
      return typeof violation.value === 'string'
        ? nearestByName(violation.value, ds.components, (name) => `Swap to ${name} from your design system`)
        : null;
    default:
      return null;
  }
}

/** Attach a recommendation (or an honest null) to every violation. */
export function recommendAll(violations: Violation[], ds: DsIndex): Violation[] {
  return violations.map((violation) => ({
    ...violation,
    recommendation: recommendForViolation(violation, ds)
  }));
}
