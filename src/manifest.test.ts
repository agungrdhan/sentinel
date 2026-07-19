import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

/**
 * Regression guard for AGU-15: Figma gates plugin APIs behind manifest
 * declarations that only fail at runtime, which CI can't exercise. Assert
 * the manifest grants everything the main thread actually calls.
 */
const manifest = JSON.parse(readFileSync('manifest.json', 'utf-8'));

describe('manifest.json runtime permissions (AGU-15)', () => {
  test('declares the teamlibrary permission required by figma.teamLibrary (FR-01)', () => {
    expect(manifest.permissions).toContain('teamlibrary');
  });

  test('keeps dynamic-page document access required by the async style/variable APIs', () => {
    expect(manifest.documentAccess).toBe('dynamic-page');
  });

  test('allowlists exactly the AI providers + Figma REST API + thumbnail CDN (FR-10, FR-11, AGU-39)', () => {
    expect(manifest.networkAccess.allowedDomains).toEqual([
      'https://api.anthropic.com',
      'https://api.openai.com',
      'https://generativelanguage.googleapis.com',
      'https://api.figma.com',
      'https://s3-alpha.figma.com',
      'https://s3-alpha-sig.figma.com'
    ]);
  });
});
