import { describe, expect, test } from 'vitest';
import { summarizeIngestion } from './ingestion';
import type { IngestionInput } from './types';

const named = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `item-${i}` }));
const collections = (...libraryNames: string[]) =>
  libraryNames.map((libraryName, i) => ({ name: `collection-${i}`, libraryName }));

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
        libraryCollections: collections('Acme DS', 'Acme DS'),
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
    const summary = summarizeIngestion(input({ libraryCollections: collections('Acme DS') }));
    expect(summary.status).toBe('ready');
  });

  test('status is no-library when no library collection is enabled', () => {
    const summary = summarizeIngestion(
      input({ localPaintStyles: named(4), localComponents: named(2) })
    );
    expect(summary.status).toBe('no-library');
  });

  // AGU-16: the user must be able to verify WHICH design system was read.
  test('lists the enabled library names, de-duplicated, in order', () => {
    const summary = summarizeIngestion(
      input({ libraryCollections: collections('AiSound DS', 'AiSound DS', 'Icons Kit') })
    );
    expect(summary.libraryNames).toEqual(['AiSound DS', 'Icons Kit']);
  });

  test('library names are empty when no library is enabled', () => {
    expect(summarizeIngestion(input()).libraryNames).toEqual([]);
  });
});
