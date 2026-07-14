import { MIXED, type ScannableNode } from './types';

/**
 * FR-06 (AGU-10): deterministic, design-checkable WCAG 2.2 AA checks —
 * text contrast (1.4.3), target size (2.5.8, 44px per the PRD mandate),
 * and a minimum text size floor. Static designs can't prove runtime
 * behavior, so the score covers only this subset (the report says so).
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

const MIN_TARGET_PX = 44;
const MIN_TEXT_PX = 12;

export function scanWcag(root: ScannableNode): WcagResult {
  const issues: WcagIssue[] = [];
  let total = 0;
  let passed = 0;

  const check = (ok: boolean, issue: () => WcagIssue) => {
    total += 1;
    if (ok) passed += 1;
    else issues.push(issue());
  };

  const visit = (node: ScannableNode, background: RGB | null) => {
    if (node.visible === false) return;

    if (node.type === 'TEXT') {
      const textColor = solidColorOf(node.fills);
      const fontSize = typeof node.fontSize === 'number' ? node.fontSize : null;
      const fontWeight = typeof node.fontWeight === 'number' ? node.fontWeight : 400;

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
      check(node.width >= MIN_TARGET_PX && node.height >= MIN_TARGET_PX, () => ({
        nodeId: node.id,
        nodeName: node.name,
        check: 'target-size',
        measured: `${Math.round(node.width!)}×${Math.round(node.height!)}px`,
        required: `${MIN_TARGET_PX}×${MIN_TARGET_PX}px`,
        fix: `Enlarge the touch target to at least ${MIN_TARGET_PX}×${MIN_TARGET_PX}px (WCAG 2.5.8).`
      }));
    }

    const ownFill = solidColorOf(node.fills);
    const childBackground = node.type === 'TEXT' ? background : (ownFill ?? background);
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
