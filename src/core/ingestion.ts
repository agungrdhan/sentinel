import type { IngestionInput, IngestionSummary } from './types';

/**
 * FR-01 (AGU-5): summarize what was read from the enabled library and
 * local styles/components. `no-library` drives the guided empty state —
 * the Plugin API cannot enable a library, so the UI must link the user
 * to Figma's own "enable library" step.
 */
export function summarizeIngestion(input: IngestionInput): IngestionSummary {
  const libraryNames: string[] = [];
  for (const collection of input.libraryCollections) {
    if (!libraryNames.includes(collection.libraryName)) libraryNames.push(collection.libraryName);
  }
  return {
    status: input.libraryCollections.length > 0 ? 'ready' : 'no-library',
    libraryNames,
    counts: {
      libraryCollections: input.libraryCollections.length,
      localPaintStyles: input.localPaintStyles.length,
      localTextStyles: input.localTextStyles.length,
      localEffectStyles: input.localEffectStyles.length,
      localComponents: input.localComponents.length
    }
  };
}
