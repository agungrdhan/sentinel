import { describe, expect, test } from 'vitest';
import {
  buildComponentSetsRequest,
  buildComponentsRequest,
  buildFileNameRequest,
  buildStylesRequest,
  classifyFigmaRestError,
  isCatalogFresh,
  parseComponentsCatalog,
  parseFigmaFileKey,
  parseFileName,
  parseFileThumbnail,
  parseStylesCatalog
} from './figmarest';

describe('Figma REST access (P2 FR-11 / AGU-22)', () => {
  describe('parseFigmaFileKey', () => {
    test('parses /file/ and /design/ URLs', () => {
      expect(parseFigmaFileKey('https://www.figma.com/file/AbC123xyz/My-DS')).toBe('AbC123xyz');
      expect(
        parseFigmaFileKey('https://www.figma.com/design/AbC123xyz/DUPLICATED-AiSound?node-id=1-2&t=x')
      ).toBe('AbC123xyz');
    });

    test('parses branch, proto, and no-www variants', () => {
      expect(parseFigmaFileKey('https://figma.com/file/K3y456/Name/branch/Br4nch/')).toBe('K3y456');
      expect(parseFigmaFileKey('https://www.figma.com/proto/K3y456/Name')).toBe('K3y456');
    });

    test('accepts a bare file key', () => {
      expect(parseFigmaFileKey('  AbC123xyz  ')).toBe('AbC123xyz');
    });

    test('rejects non-figma URLs and empty input', () => {
      expect(parseFigmaFileKey('https://example.com/file/AbC123/Name')).toBeNull();
      expect(parseFigmaFileKey('https://www.figma.com/community/plugin/123')).toBeNull();
      expect(parseFigmaFileKey('')).toBeNull();
      expect(parseFigmaFileKey('not a url or key!!')).toBeNull();
    });
  });

  describe('buildFileNameRequest', () => {
    test('requests the file at depth 1 with the token header', () => {
      const req = buildFileNameRequest('AbC123', 'figd_token');
      expect(req.url).toBe('https://api.figma.com/v1/files/AbC123?depth=1');
      expect(req.method).toBe('GET');
      expect(req.headers['X-Figma-Token']).toBe('figd_token');
      expect(req.body).toBeUndefined();
    });
  });

  describe('parseFileName', () => {
    test('extracts the file name from the response', () => {
      expect(parseFileName({ name: 'DUPLICATED - AiSound - Design System' })).toBe(
        'DUPLICATED - AiSound - Design System'
      );
    });

    test('unexpected shapes return null', () => {
      expect(parseFileName({})).toBeNull();
      expect(parseFileName(null)).toBeNull();
      expect(parseFileName({ name: 42 })).toBeNull();
    });
  });

  // AGU-39: the connected card shows the DS file's cover thumbnail.
  describe('parseFileThumbnail', () => {
    test('extracts an https thumbnail URL from the file response', () => {
      expect(
        parseFileThumbnail({ name: 'DS', thumbnailUrl: 'https://s3-alpha.figma.com/thumbnails/abc' })
      ).toBe('https://s3-alpha.figma.com/thumbnails/abc');
    });

    test('missing, non-string, or non-https values return null', () => {
      expect(parseFileThumbnail({})).toBeNull();
      expect(parseFileThumbnail(null)).toBeNull();
      expect(parseFileThumbnail({ thumbnailUrl: 42 })).toBeNull();
      expect(parseFileThumbnail({ thumbnailUrl: 'http://insecure.example/x' })).toBeNull();
    });
  });

  // P2 FR-12 (AGU-23): full published catalog.
  describe('catalog requests', () => {
    test('styles, components, and component_sets endpoints with the token header', () => {
      expect(buildStylesRequest('K1', 't').url).toBe('https://api.figma.com/v1/files/K1/styles');
      expect(buildComponentsRequest('K1', 't').url).toBe('https://api.figma.com/v1/files/K1/components');
      expect(buildComponentSetsRequest('K1', 't').url).toBe(
        'https://api.figma.com/v1/files/K1/component_sets'
      );
      expect(buildStylesRequest('K1', 'tok').headers['X-Figma-Token']).toBe('tok');
    });
  });

  describe('parseStylesCatalog', () => {
    test('extracts key/name/styleType from the REST envelope', () => {
      const catalog = parseStylesCatalog({
        meta: {
          styles: [
            { key: 's1', name: 'color/primary', style_type: 'FILL' },
            { key: 's2', name: 'type/body', style_type: 'TEXT' }
          ]
        }
      });
      expect(catalog).toEqual([
        { key: 's1', name: 'color/primary', styleType: 'FILL' },
        { key: 's2', name: 'type/body', styleType: 'TEXT' }
      ]);
    });

    test('unexpected shapes yield an empty catalog', () => {
      expect(parseStylesCatalog({})).toEqual([]);
      expect(parseStylesCatalog(null)).toEqual([]);
    });
  });

  describe('parseComponentsCatalog', () => {
    test('extracts key/name from components and component_sets envelopes', () => {
      expect(
        parseComponentsCatalog({ meta: { components: [{ key: 'c1', name: 'Button/Primary' }] } })
      ).toEqual([{ key: 'c1', name: 'Button/Primary' }]);
      expect(
        parseComponentsCatalog({ meta: { component_sets: [{ key: 'cs1', name: 'Button' }] } })
      ).toEqual([{ key: 'cs1', name: 'Button' }]);
    });

    test('skips malformed entries', () => {
      expect(
        parseComponentsCatalog({ meta: { components: [{ key: 'c1' }, { key: 'c2', name: 'Ok' }] } })
      ).toEqual([{ key: 'c2', name: 'Ok' }]);
    });
  });

  describe('isCatalogFresh (15-minute TTL for REST rate limits)', () => {
    test('fresh within the TTL, stale after it', () => {
      const now = 1_000_000_000;
      expect(isCatalogFresh(now - 14 * 60 * 1000, now)).toBe(true);
      expect(isCatalogFresh(now - 16 * 60 * 1000, now)).toBe(false);
      expect(isCatalogFresh(undefined, now)).toBe(false);
    });
  });

  describe('classifyFigmaRestError', () => {
    test('maps the AC error kinds with hints', () => {
      expect(classifyFigmaRestError(403)).toMatchObject({ kind: 'invalid-token' });
      expect(classifyFigmaRestError(404)).toMatchObject({ kind: 'no-access' });
      expect(classifyFigmaRestError(429)).toMatchObject({ kind: 'rate-limited' });
      expect(classifyFigmaRestError(null)).toMatchObject({ kind: 'network' });
      expect(classifyFigmaRestError(500)).toMatchObject({ kind: 'server' });
    });

    test('every classification carries a message and a remediation hint', () => {
      for (const status of [403, 404, 429, 500, null]) {
        const error = classifyFigmaRestError(status);
        expect(error.message.length).toBeGreaterThan(0);
        expect(error.hint.length).toBeGreaterThan(0);
      }
    });
  });
});
