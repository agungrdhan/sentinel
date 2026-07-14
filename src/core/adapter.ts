import { MIXED, type ScannableNode } from './types';

/**
 * Structural view of a real Figma SceneNode. `figma.mixed` is a Symbol,
 * so mixed-capable properties are typed `| symbol`; the caller passes the
 * actual sentinel so this stays testable outside the plugin sandbox.
 */
export interface FigmaLikeNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  fills?: readonly unknown[] | symbol;
  fillStyleId?: string | symbol;
  strokes?: readonly unknown[];
  strokeStyleId?: string;
  effects?: readonly unknown[];
  effectStyleId?: string;
  textStyleId?: string | symbol;
  cornerRadius?: number | symbol;
  layoutMode?: 'NONE' | 'HORIZONTAL' | 'VERTICAL' | 'GRID';
  itemSpacing?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  boundVariables?: Readonly<Record<string, unknown>>;
  /** Present (non-null) on frames created by detaching an instance. */
  detachedInfo?: unknown;
  children?: readonly FigmaLikeNode[];
}

/**
 * Convert a Figma node tree into the serializable ScannableNode shape.
 * Instance internals are owned by the design system, not this screen,
 * so INSTANCE children are not descended into.
 */
export function toScannable(node: FigmaLikeNode, mixedSentinel: unknown): ScannableNode {
  const demix = <T>(value: T | symbol): T | typeof MIXED | undefined =>
    value === mixedSentinel ? MIXED : (value as T | undefined);

  const children =
    node.type === 'INSTANCE'
      ? []
      : (node.children ?? []).map((child) => toScannable(child, mixedSentinel));

  return {
    id: node.id,
    name: node.name,
    type: node.type,
    visible: node.visible,
    fills: demix(node.fills),
    fillStyleId: demix(node.fillStyleId),
    strokes: node.strokes,
    strokeStyleId: node.strokeStyleId,
    effects: node.effects,
    effectStyleId: node.effectStyleId,
    textStyleId: demix(node.textStyleId),
    cornerRadius: demix(node.cornerRadius),
    layoutMode: node.layoutMode,
    itemSpacing: node.itemSpacing,
    paddingLeft: node.paddingLeft,
    paddingRight: node.paddingRight,
    paddingTop: node.paddingTop,
    paddingBottom: node.paddingBottom,
    boundVariables: node.boundVariables,
    detached: node.detachedInfo != null,
    children
  };
}
