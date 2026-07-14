/**
 * Shared types for Sentinel core logic (pure — no Figma API imports here,
 * so everything in src/core is unit-testable off the main thread).
 */

/** A named design-system entity, as collected by the main thread. */
export interface NamedItem {
  name: string;
}

/** Raw material gathered by the main thread for FR-01 ingestion. */
export interface IngestionInput {
  /** Enabled library variable collections (figma.teamLibrary). */
  libraryCollections: { name: string; libraryName: string }[];
  localPaintStyles: NamedItem[];
  localTextStyles: NamedItem[];
  localEffectStyles: NamedItem[];
  localComponents: NamedItem[];
}

export type IngestionStatus = 'ready' | 'no-library';

/** FR-01 output: counts + whether the guided empty state must show. */
export interface IngestionSummary {
  status: IngestionStatus;
  /** Enabled library names, de-duplicated — shown so users can verify the read (AGU-16). */
  libraryNames: string[];
  counts: {
    libraryCollections: number;
    localPaintStyles: number;
    localTextStyles: number;
    localEffectStyles: number;
    localComponents: number;
  };
}

/**
 * Sentinel's mixed sentinel. The main thread converts `figma.mixed`
 * (a Symbol, which cannot cross postMessage) to this string.
 */
export const MIXED = 'sentinel:mixed';

/**
 * Minimal structural view of a Figma scene node used by the consistency
 * scanner. Real SceneNodes satisfy this shape after main-thread adaptation.
 */
export interface ScannableNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  fills?: readonly unknown[] | typeof MIXED;
  fillStyleId?: string | typeof MIXED;
  strokes?: readonly unknown[];
  strokeStyleId?: string;
  effects?: readonly unknown[];
  effectStyleId?: string;
  textStyleId?: string | typeof MIXED;
  cornerRadius?: number | typeof MIXED;
  layoutMode?: 'NONE' | 'HORIZONTAL' | 'VERTICAL' | 'GRID';
  itemSpacing?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  /** Keys of properties bound to variables (from node.boundVariables). */
  boundVariables?: Readonly<Record<string, unknown>>;
  /** True when the node is a frame produced by detaching an instance. */
  detached?: boolean;
  /* Geometry / typography / interactivity — used by the WCAG scan (FR-06). */
  width?: number;
  height?: number;
  fontSize?: number | typeof MIXED;
  fontWeight?: number | typeof MIXED;
  /** True when the node has prototype reactions (interactive). */
  hasReactions?: boolean;
  children?: ScannableNode[];
}

/** One off-system finding (FR-04): node + the specific raw property. */
export interface Violation {
  nodeId: string;
  nodeName: string;
  /** Human-readable property, e.g. "Fill", "Item spacing". */
  property: string;
  detail?: string;
  /** The raw value (hex string or px number) — feeds FR-05 recommendations. */
  value?: string | number;
  /** FR-05: nearest DS match; null = no reasonable match; absent = n/a. */
  recommendation?: string | null;
}

/** FR-04 output: score = bound / total design-decision points. */
export interface ConsistencyResult {
  /** 0–100, rounded. 100 when there are no decisions to make. */
  score: number;
  totalDecisions: number;
  boundDecisions: number;
  nodesScanned: number;
  violations: Violation[];
}
