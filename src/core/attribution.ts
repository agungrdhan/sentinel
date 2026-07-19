import { MIXED, type ConsistencyResult, type ScannableNode, type Violation } from './types';

/**
 * P2 FR-13 (AGU-24): key-exact matching between the working file and the
 * REST-read DS catalog. Published keys are stable identifiers, so bound
 * layers get deterministic attributions ("uses AiSound/Button/Primary"),
 * and remote assets from a *different* library are flagged as off-system.
 * Pure logic - the main thread resolves style/component info via the
 * Figma API and feeds it in.
 */

export interface BoundStyleUsage {
  nodeId: string;
  nodeName: string;
  /** Matches the consistency scan's property labels. */
  property: string;
  styleId: string;
}

const STYLE_PROPERTIES: ReadonlyArray<[keyof ScannableNode & string, string]> = [
  ['fillStyleId', 'Fill'],
  ['strokeStyleId', 'Stroke'],
  ['textStyleId', 'Typography'],
  ['effectStyleId', 'Effect']
];

/** Walk the tree collecting every bound (non-mixed) style reference. */
export function collectBoundStyleUsages(root: ScannableNode): BoundStyleUsage[] {
  const usages: BoundStyleUsage[] = [];
  const visit = (node: ScannableNode) => {
    if (node.visible === false) return;
    for (const [key, property] of STYLE_PROPERTIES) {
      const value = node[key];
      if (typeof value === 'string' && value && value !== MIXED) {
        usages.push({ nodeId: node.id, nodeName: node.name, property, styleId: value });
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(root);
  return usages;
}

export interface StyleInfo {
  key: string;
  name: string;
  remote: boolean;
}

export interface Attribution {
  nodeId: string;
  nodeName: string;
  property: string;
  /** The DS asset the layer uses, e.g. "AiSound/color/primary". */
  assetName: string;
}

export interface AttributionResult {
  attributions: Attribution[];
  violations: Violation[];
}

export function attributeStyles(
  usages: BoundStyleUsage[],
  infoById: Record<string, StyleInfo | undefined>,
  catalogKeys: ReadonlySet<string>
): AttributionResult {
  const attributions: Attribution[] = [];
  const violations: Violation[] = [];

  for (const usage of usages) {
    const info = infoById[usage.styleId];
    if (!info || !info.remote) continue; // Local styles are the file's own business.
    if (catalogKeys.has(info.key)) {
      attributions.push({
        nodeId: usage.nodeId,
        nodeName: usage.nodeName,
        property: usage.property,
        assetName: info.name
      });
    } else {
      violations.push({
        nodeId: usage.nodeId,
        nodeName: usage.nodeName,
        property: 'Foreign library style',
        detail: `${usage.property} bound to “${info.name}” from a different library than your design system`,
        value: info.name
      });
    }
  }

  return { attributions, violations };
}

export interface InstanceComponentInfo {
  nodeId: string;
  nodeName: string;
  key: string | null;
  name: string | null;
  remote: boolean;
}

export function attributeComponents(
  instances: InstanceComponentInfo[],
  catalogKeys: ReadonlySet<string>
): AttributionResult {
  const attributions: Attribution[] = [];
  const violations: Violation[] = [];

  for (const instance of instances) {
    if (!instance.remote || !instance.key || !instance.name) continue;
    if (catalogKeys.has(instance.key)) {
      attributions.push({
        nodeId: instance.nodeId,
        nodeName: instance.nodeName,
        property: 'Component',
        assetName: instance.name
      });
    } else {
      violations.push({
        nodeId: instance.nodeId,
        nodeName: instance.nodeName,
        property: 'Foreign library component',
        detail: `Instance of “${instance.name}” from a different library than your design system`,
        value: instance.name
      });
    }
  }

  return { attributions, violations };
}

/** Foreign findings are off-system decisions: extend totals and rescore. */
export function applyForeignViolations(
  result: ConsistencyResult,
  foreign: Violation[]
): ConsistencyResult {
  if (foreign.length === 0) return result;
  const totalDecisions = result.totalDecisions + foreign.length;
  return {
    ...result,
    totalDecisions,
    violations: [...result.violations, ...foreign],
    score: totalDecisions === 0 ? 100 : Math.round((result.boundDecisions / totalDecisions) * 100)
  };
}
