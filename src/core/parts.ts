/**
 * AGU-39: Recognized/Disengaged classification for the Select step.
 * A "part" is one candidate unit inside the user's chosen frame - a
 * component instance, or a plain layer subtree containing no instance.
 * Pure logic: the main thread resolves instance/component facts via the
 * Figma API and feeds them in, mirroring the attribution engine's rules
 * (catalog key match when a REST catalog exists; any remote instance
 * counts when detection is usage-based).
 */

export interface PartCandidate {
  nodeId: string;
  nodeName: string;
  isInstance: boolean;
  /** Published component key (null for local/plain or unresolvable). */
  key: string | null;
  componentName: string | null;
  remote: boolean;
}

export type PartReason = 'ds-match' | 'foreign-library' | 'local-component' | 'unbound';

export interface PartRef {
  nodeId: string;
  nodeName: string;
  /** The component the part is (or claims to be), when known. */
  assetName: string | null;
  reason: PartReason;
}

export interface PartClassification {
  recognized: PartRef[];
  disengaged: PartRef[];
}

export function classifyParts(
  candidates: PartCandidate[],
  catalogKeys: ReadonlySet<string>,
  hasCatalog: boolean
): PartClassification {
  const recognized: PartRef[] = [];
  const disengaged: PartRef[] = [];

  for (const candidate of candidates) {
    const ref = (reason: PartReason): PartRef => ({
      nodeId: candidate.nodeId,
      nodeName: candidate.nodeName,
      assetName: candidate.componentName,
      reason
    });

    if (!candidate.isInstance) {
      disengaged.push(ref('unbound'));
    } else if (!candidate.remote) {
      disengaged.push(ref('local-component'));
    } else if (!hasCatalog) {
      recognized.push(ref('ds-match'));
    } else if (candidate.key !== null && catalogKeys.has(candidate.key)) {
      recognized.push(ref('ds-match'));
    } else {
      disengaged.push(ref('foreign-library'));
    }
  }

  return { recognized, disengaged };
}
