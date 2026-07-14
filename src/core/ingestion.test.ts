import { describe, expect, test } from 'vitest';
import { normalizeLibraryLabel, summarizeIngestion } from './ingestion';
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
  remoteStylesInUse: 0,
  remoteComponentsInUse: 0,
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
      localComponents: 7,
      remoteStylesInUse: 0,
      remoteComponentsInUse: 0
    });
  });

  test('status is ready via variables when a library collection is enabled', () => {
    const summary = summarizeIngestion(input({ libraryCollections: collections('Acme DS') }));
    expect(summary.status).toBe('ready');
    expect(summary.detection).toBe('variables');
  });

  // AGU-20: styles/components-only libraries publish no variable collections
  // (the only enumerable Plugin API signal) — usage is the second signal.
  test('status is ready via usage when remote styles are in use without variables', () => {
    const summary = summarizeIngestion(input({ remoteStylesInUse: 6 }));
    expect(summary.status).toBe('ready');
    expect(summary.detection).toBe('usage');
    expect(summary.counts.remoteStylesInUse).toBe(6);
  });

  test('status is ready via usage when remote components are in use without variables', () => {
    const summary = summarizeIngestion(input({ remoteComponentsInUse: 3 }));
    expect(summary.status).toBe('ready');
    expect(summary.detection).toBe('usage');
    expect(summary.counts.remoteComponentsInUse).toBe(3);
  });

  test('variables detection wins when both signals are present', () => {
    const summary = summarizeIngestion(
      input({ libraryCollections: collections('Acme DS'), remoteStylesInUse: 6 })
    );
    expect(summary.detection).toBe('variables');
  });

  test('status is no-library only when neither signal is present', () => {
    const summary = summarizeIngestion(
      input({ localPaintStyles: named(4), localComponents: named(2) })
    );
    expect(summary.status).toBe('no-library');
    expect(summary.detection).toBe('none');
  });

  // AGU-21: user-provided label for usage-detected libraries (Figma exposes
  // no name for variable-less libraries).
  describe('normalizeLibraryLabel', () => {
    test('trims and collapses internal whitespace', () => {
      expect(normalizeLibraryLabel('  DUPLICATED - AiSound  -  Design System  ')).toBe(
        'DUPLICATED - AiSound - Design System'
      );
    });

    test('caps at 60 characters', () => {
      expect(normalizeLibraryLabel('x'.repeat(80))).toHaveLength(60);
    });

    test('empty or whitespace-only input yields null', () => {
      expect(normalizeLibraryLabel('')).toBeNull();
      expect(normalizeLibraryLabel('   ')).toBeNull();
    });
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
