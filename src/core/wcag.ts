import { MIXED, type ScannableNode } from './types';

/**
 * FR-06 (AGU-10): deterministic, design-checkable WCAG 2.2 AA checks -
 * text contrast (1.4.3), target size (two-tier per AGU-60: 24px AA floor
 * from SC 2.5.8, 44px AAA/HIG best-practice advisory from SC 2.5.5), and
 * a minimum text size floor. Static designs can't prove runtime behavior,
 * so the score covers only this subset (the report says so).
 */

interface RGB {
  r: number;
  g: number;
  b: number;
}

const channelLuminance = (value: number): number =>
  value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);

const relativeLuminance = (color: RGB): number =>
  0.2126 * channelLuminance(color.r) +
  0.7152 * channelLuminance(color.g) +
  0.0722 * channelLuminance(color.b);

/** WCAG contrast ratio, 1–21. */
export function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [lighter, darker] = la >= lb ? [la, lb] : [lb, la];
  return (lighter + 0.05) / (darker + 0.05);
}

/** Large text (≥24px, or ≥18.66px bold) needs 3:1; normal text 4.5:1. */
export function requiredContrastRatio(fontSize: number, fontWeight: number): number {
  const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
  return isLarge ? 3 : 4.5;
}

export type WcagCheck = 'contrast' | 'target-size' | 'text-size';

export interface WcagIssue {
  nodeId: string;
  nodeName: string;
  check: WcagCheck;
  /** e.g. "2.9:1" or "120×28px". */
  measured?: string;
  /** e.g. "4.5:1" or "44×44px". */
  required?: string;
  fix: string;
  /** AGU-60: true = meets AA but falls short of a best practice; does not
      count against the score. */
  advisory?: boolean;
}

export interface WcagResult {
  /** 0–100: passed / total checks. 100 when nothing was checkable. */
  score: number;
  totalChecks: number;
  passedChecks: number;
  issues: WcagIssue[];
}

interface SolidPaintLike {
  type?: string;
  visible?: boolean;
  color?: RGB;
}

const solidColorOf = (fills: ScannableNode['fills']): RGB | null => {
  if (!Array.isArray(fills)) return null;
  const paint = fills.find(
    (p): p is SolidPaintLike =>
      typeof p === 'object' &&
      p !== null &&
      (p as SolidPaintLike).type === 'SOLID' &&
      (p as SolidPaintLike).visible !== false
  );
  return paint?.color ?? null;
};

const INTERACTIVE_NAME = /\b(button|btn|link|input|tab|chip|toggle|checkbox|switch|cta|icon.?button)\b/i;

/** WCAG 2.2 AA floor (SC 2.5.8 Target Size Minimum). */
const AA_TARGET_PX = 24;
/** Best practice: WCAG AAA (SC 2.5.5) and Apple HIG both say 44. */
const BEST_TARGET_PX = 44;
const MIN_TEXT_PX = 12;

interface PaintedRegion {
  box: { x: number; y: number; width: number; height: number };
  color: RGB;
}

export function scanWcag(root: ScannableNode): WcagResult {
  const issues: WcagIssue[] = [];
  let total = 0;
  let passed = 0;

  const check = (ok: boolean, issue: () => WcagIssue) => {
    total += 1;
    if (ok) passed += 1;
    else issues.push(issue());
  };

  // AGU-63: text often sits ON an overlapping sibling shape (an ellipse
  // can't have children), so the ancestor chain alone infers the wrong
  // background. Every solid-filled non-text node visited so far is a
  // painted region (document order ≈ z-order); a text's effective
  // background is the most recent region containing its center.
  const painted: PaintedRegion[] = [];
  const backgroundAt = (box: ScannableNode['absoluteBox']): RGB | null => {
    if (!box) return null;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    for (let i = painted.length - 1; i >= 0; i -= 1) {
      const region = painted[i];
      if (
        cx >= region.box.x &&
        cx <= region.box.x + region.box.width &&
        cy >= region.box.y &&
        cy <= region.box.y + region.box.height
      ) {
        return region.color;
      }
    }
    return null;
  };

  const visit = (node: ScannableNode, inherited: RGB | null) => {
    if (node.visible === false) return;

    if (node.type === 'TEXT') {
      const textColor = solidColorOf(node.fills);
      const fontSize = typeof node.fontSize === 'number' ? node.fontSize : null;
      const fontWeight = typeof node.fontWeight === 'number' ? node.fontWeight : 400;
      const background = backgroundAt(node.absoluteBox) ?? inherited;

      // Contrast is only checkable with a resolvable text/background pair.
      if (textColor && background && fontSize !== null) {
        const measured = contrastRatio(textColor, background);
        const required = requiredContrastRatio(fontSize, fontWeight);
        check(measured >= required, () => ({
          nodeId: node.id,
          nodeName: node.name,
          check: 'contrast',
          measured: `${(Math.round(measured * 10) / 10).toFixed(1)}:1`,
          required: `${required}:1`,
          fix: `Adjust the text or background color to reach at least ${required}:1 (WCAG 1.4.3).`
        }));
      }

      if (fontSize !== null && node.fontSize !== MIXED) {
        check(fontSize >= MIN_TEXT_PX, () => ({
          nodeId: node.id,
          nodeName: node.name,
          check: 'text-size',
          measured: `${fontSize}px`,
          required: `${MIN_TEXT_PX}px`,
          fix: `Increase the font size to at least ${MIN_TEXT_PX}px for readability.`
        }));
      }
    }

    const interactive = node.hasReactions === true || INTERACTIVE_NAME.test(node.name);
    if (interactive && typeof node.width === 'number' && typeof node.height === 'number') {
      const width = node.width;
      const height = node.height;
      const measured = `${Math.round(width)}×${Math.round(height)}px`;
      const meetsAA = width >= AA_TARGET_PX && height >= AA_TARGET_PX;
      check(meetsAA, () => ({
        nodeId: node.id,
        nodeName: node.name,
        check: 'target-size',
        measured,
        required: `${AA_TARGET_PX}×${AA_TARGET_PX}px`,
        fix: `Enlarge the touch target to at least ${AA_TARGET_PX}×${AA_TARGET_PX}px (WCAG 2.2 AA, SC 2.5.8).`
      }));
      // AGU-60: between the AA floor and 44px, surface a non-scoring
      // advisory - the target complies, but comfortable touch says grow it.
      if (meetsAA && (width < BEST_TARGET_PX || height < BEST_TARGET_PX)) {
        issues.push({
          nodeId: node.id,
          nodeName: node.name,
          check: 'target-size',
          advisory: true,
          measured,
          required: `${BEST_TARGET_PX}×${BEST_TARGET_PX}px`,
          fix: `Meets AA - consider at least ${BEST_TARGET_PX}×${BEST_TARGET_PX}px (WCAG AAA 2.5.5 / Apple HIG) for comfortable touch.`
        });
      }
    }

    const ownFill = solidColorOf(node.fills);
    if (node.type !== 'TEXT' && ownFill && node.absoluteBox) {
      painted.push({ box: node.absoluteBox, color: ownFill });
    }
    const childBackground = node.type === 'TEXT' ? inherited : (ownFill ?? inherited);
    for (const child of node.children ?? []) visit(child, childBackground);
  };

  // The root's own fill is the base background; the root itself isn't a
  // check target (a screen isn't text or a touch target).
  visit(root, null);

  return {
    score: total === 0 ? 100 : Math.round((passed / total) * 100),
    totalChecks: total,
    passedChecks: passed,
    issues
  };
}
