import { rgbToHex } from './inspection';
import { MIXED, type ConsistencyResult, type ScannableNode, type Violation } from './types';

interface SolidPaintLike {
  type?: string;
  color?: { r: number; g: number; b: number };
}

/** Hex of the first solid paint, for FR-05 value-proximity matching. */
function firstSolidHex(paints: readonly unknown[] | typeof MIXED | undefined): string | undefined {
  if (!Array.isArray(paints)) return undefined;
  const paint = paints.find(
    (p): p is SolidPaintLike =>
      typeof p === 'object' && p !== null && (p as SolidPaintLike).type === 'SOLID'
  );
  return paint?.color ? rgbToHex(paint.color) : undefined;
}

/**
 * FR-04 (AGU-8): deterministic consistency scan.
 *
 * Every place a designer made a themeable choice (fill, stroke, text style,
 * effect, corner radius, auto-layout spacing) is one "design decision point".
 * A decision is bound when it references a style or variable; otherwise it is
 * a violation listing the node and the specific off-system property.
 * Score = bound / total, as a whole percent. No decisions = 100.
 */
export function scanConsistency(root: ScannableNode): ConsistencyResult {
  const violations: Violation[] = [];
  let total = 0;
  let bound = 0;
  let nodesScanned = 0;

  const flag = (node: ScannableNode, property: string, detail?: string, value?: string | number) => {
    total += 1;
    violations.push({ nodeId: node.id, nodeName: node.name, property, detail, value });
  };

  const pass = () => {
    total += 1;
    bound += 1;
  };

  const visit = (node: ScannableNode) => {
    if (node.visible === false) return;
    nodesScanned += 1;

    const vars = node.boundVariables ?? {};

    // AGU-59: the evaluated root is the subject of the scan, not a design
    // decision inside it - detaching a full-page template instance to make
    // the screen readable is a workflow step, not a violation.
    if (node.detached && node !== root) {
      flag(node, 'Detached component', 'Instance was detached from its main component');
    }

    if (node.fills !== MIXED && (node.fills?.length ?? 0) > 0) {
      if (node.fillStyleId === MIXED) flag(node, 'Fill', 'Mixed fill styles');
      else if (node.fillStyleId || vars.fills) pass();
      else flag(node, 'Fill', 'Raw color instead of a bound token/style', firstSolidHex(node.fills));
    }

    if ((node.strokes?.length ?? 0) > 0) {
      if (node.strokeStyleId || vars.strokes) pass();
      else flag(node, 'Stroke', 'Raw color instead of a bound token/style', firstSolidHex(node.strokes));
    }

    if (node.type === 'TEXT') {
      if (node.textStyleId === MIXED) flag(node, 'Typography', 'Mixed text styles');
      else if (node.textStyleId || vars.fontSize || vars.fontFamily || vars.fontWeight) pass();
      else flag(node, 'Typography', 'Raw type settings instead of a bound text style');
    }

    if ((node.effects?.length ?? 0) > 0) {
      if (node.effectStyleId) pass();
      else flag(node, 'Effect', 'Raw effect instead of a bound effect style');
    }

    if (typeof node.cornerRadius === 'number' && node.cornerRadius > 0) {
      const radiusBound =
        vars.cornerRadius ??
        vars.topLeftRadius ??
        vars.topRightRadius ??
        vars.bottomLeftRadius ??
        vars.bottomRightRadius;
      if (radiusBound) pass();
      else flag(node, 'Corner radius', `Raw radius ${node.cornerRadius}px`, node.cornerRadius);
    }

    if (node.layoutMode && node.layoutMode !== 'NONE') {
      const spacing: Array<[keyof ScannableNode & string, string]> = [
        ['itemSpacing', 'Item spacing'],
        ['paddingLeft', 'Padding left'],
        ['paddingRight', 'Padding right'],
        ['paddingTop', 'Padding top'],
        ['paddingBottom', 'Padding bottom']
      ];
      for (const [key, label] of spacing) {
        // AGU-58: spacing "Auto" (space-between) still reports the last
        // numeric itemSpacing, but the value is inert - not a decision.
        if (key === 'itemSpacing' && node.primaryAxisAlignItems === 'SPACE_BETWEEN') continue;
        const value = node[key];
        if (typeof value !== 'number' || value <= 0) continue;
        if (vars[key]) pass();
        else flag(node, label, `Raw value ${value}px`, value);
      }
    }

    for (const child of node.children ?? []) visit(child);
  };

  visit(root);

  return {
    score: total === 0 ? 100 : Math.round((bound / total) * 100),
    totalDecisions: total,
    boundDecisions: bound,
    nodesScanned,
    violations
  };
}
