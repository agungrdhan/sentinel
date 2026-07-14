import type { IngestionInput, IngestionSummary } from './types';

/**
 * FR-01 (AGU-5): summarize what was read from the enabled library and
 * local styles/components. `no-library` drives the guided empty state —
 * the Plugin API cannot enable a library, so the UI must link the user
 * to Figma's own "enable library" step.
 */
/**
 * AGU-21: user-provided display label for usage-detected libraries — Figma
 * exposes no name for variable-less libraries, so the user supplies one.
 */
export function normalizeLibraryLabel(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function summarizeIngestion(input: IngestionInput): IngestionSummary {
  const libraryNames: string[] = [];
  for (const collection of input.libraryCollections) {
    if (!libraryNames.includes(collection.libraryName)) libraryNames.push(collection.libraryName);
  }

  // Variables are the strongest signal; remote usage covers styles/components-
  // only libraries, which publish no variable collections at all (AGU-20).
  const detection =
    input.libraryCollections.length > 0
      ? 'variables'
      : input.remoteStylesInUse + input.remoteComponentsInUse > 0
        ? 'usage'
        : 'none';

  return {
    status: detection === 'none' ? 'no-library' : 'ready',
    detection,
    libraryNames,
    counts: {
      libraryCollections: input.libraryCollections.length,
      localPaintStyles: input.localPaintStyles.length,
      localTextStyles: input.localTextStyles.length,
      localEffectStyles: input.localEffectStyles.length,
      localComponents: input.localComponents.length,
      remoteStylesInUse: input.remoteStylesInUse,
      remoteComponentsInUse: input.remoteComponentsInUse
    }
  };
}
