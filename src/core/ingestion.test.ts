import { describe, expect, test } from 'vitest';
import { summarizeIngestion } from './ingestion';
import type { IngestionInput } from './types';

const named = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `item-${i}` }));

const input = (overrides: Partial<IngestionInput> = {}): IngestionInput => ({
  libraryCollections: [],
  localPaintStyles: [],
  localTextStyles: [],
  localEffectStyles: [],
  localComponents: [],
  ...overrides
});

describe('summarizeIngestion (FR-01 / AGU-5)', () => {
  test('reports counts for every category', () => {
    const summary = summarizeIngestion(
      input({
        libraryCollections: named(2),
        localPaintStyles: named(5),
        localTextStyles: named(3),
        localEffectStyles: named(1),
        localComponents: named(7)
      })
    );

    expect(summary.counts).toEqual({
      libraryCollections: 2,
      localPaintStyles: 5,
      localTextStyles: 3,
      localEffectStyles: 1,
      localComponents: 7
    });
  });

  test('status is ready when a library collection is enabled', () => {
    const summary = summarizeIngestion(input({ libraryCollections: named(1) }));
    expect(summary.status).toBe('ready');
  });

  test('status is no-library when no library collection is enabled', () => {
    const summary = summarizeIngestion(
      input({ localPaintStyles: named(4), localComponents: named(2) })
    );
    expect(summary.status).toBe('no-library');
  });
});
