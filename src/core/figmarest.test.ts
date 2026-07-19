import { describe, expect, test } from 'vitest';
import {
  buildComponentSetsRequest,
  buildComponentsRequest,
  buildFileNameRequest,
  buildStylesRequest,
  buildVariablesRequest,
  classifyFigmaRestError,
  classifyVariablesRestError,
  isCatalogFresh,
  parseComponentsCatalog,
  parseFigmaFileKey,
  parseFileName,
  parseFileThumbnail,
  parseStylesCatalog,
  parseVariablesCatalog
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

  // AGU-41: real Figma Variables (not styles) - REST /variables/local is
  // Enterprise-only, so failures must degrade without breaking the catalog.
  describe('buildVariablesRequest', () => {
    test('requests the local variables endpoint with the token header', () => {
      const req = buildVariablesRequest('K1', 'tok');
      expect(req.url).toBe('https://api.figma.com/v1/files/K1/variables/local');
      expect(req.method).toBe('GET');
      expect(req.headers['X-Figma-Token']).toBe('tok');
    });
  });

  describe('parseVariablesCatalog', () => {
    test('resolves direct values via the collection default mode', () => {
      const response = {
        meta: {
          variableCollections: {
            c1: { defaultModeId: 'm1', modes: [{ modeId: 'm1', name: 'Mode 1' }] }
          },
          variables: {
            v1: {
              name: 'Gold',
              resolvedType: 'COLOR',
              variableCollectionId: 'c1',
              valuesByMode: { m1: { r: 0.914, g: 0.792, b: 0.459, a: 1 } }
            },
            v2: {
              name: '4',
              resolvedType: 'FLOAT',
              variableCollectionId: 'c1',
              valuesByMode: { m1: 4 }
            }
          }
        }
      };
      expect(parseVariablesCatalog(response)).toEqual([
        { name: 'Gold', resolvedType: 'COLOR', value: { r: 0.914, g: 0.792, b: 0.459, a: 1 } },
        { name: '4', resolvedType: 'FLOAT', value: 4 }
      ]);
    });

    test('resolves one level of alias to the aliased variable’s value', () => {
      const response = {
        meta: {
          variableCollections: {
            c1: { defaultModeId: 'm1', modes: [{ modeId: 'm1', name: 'Mode 1' }] },
            c2: { defaultModeId: 'm2', modes: [{ modeId: 'm2', name: 'Mode 1' }] }
          },
          variables: {
            base: {
              name: 'Gold',
              resolvedType: 'COLOR',
              variableCollectionId: 'c1',
              valuesByMode: { m1: { r: 0.9, g: 0.8, b: 0.5, a: 1 } }
            },
            alias: {
              name: 'Brand/Primary',
              resolvedType: 'COLOR',
              variableCollectionId: 'c2',
              valuesByMode: { m2: { type: 'VARIABLE_ALIAS', id: 'base' } }
            }
          }
        }
      };
      expect(parseVariablesCatalog(response)).toEqual([
        { name: 'Gold', resolvedType: 'COLOR', value: { r: 0.9, g: 0.8, b: 0.5, a: 1 } },
        { name: 'Brand/Primary', resolvedType: 'COLOR', value: { r: 0.9, g: 0.8, b: 0.5, a: 1 } }
      ]);
    });

    test('a dangling alias resolves to undefined rather than throwing', () => {
      const response = {
        meta: {
          variableCollections: { c1: { defaultModeId: 'm1', modes: [{ modeId: 'm1', name: 'Mode 1' }] } },
          variables: {
            dangling: {
              name: 'Broken',
              resolvedType: 'COLOR',
              variableCollectionId: 'c1',
              valuesByMode: { m1: { type: 'VARIABLE_ALIAS', id: 'missing' } }
            }
          }
        }
      };
      expect(parseVariablesCatalog(response)).toEqual([
        { name: 'Broken', resolvedType: 'COLOR', value: undefined }
      ]);
    });

    test('entries missing a name or resolvedType are skipped', () => {
      const response = {
        meta: {
          variableCollections: { c1: { defaultModeId: 'm1', modes: [{ modeId: 'm1', name: 'Mode 1' }] } },
          variables: { noName: { resolvedType: 'FLOAT', variableCollectionId: 'c1', valuesByMode: { m1: 4 } } }
        }
      };
      expect(parseVariablesCatalog(response)).toEqual([]);
    });

    test('unexpected shapes yield an empty catalog', () => {
      expect(parseVariablesCatalog({})).toEqual([]);
      expect(parseVariablesCatalog(null)).toEqual([]);
    });
  });

  describe('classifyVariablesRestError', () => {
    test('403 means the plan lacks Enterprise access, not an invalid token', () => {
      expect(classifyVariablesRestError(403)).toMatchObject({ kind: 'plan-restricted' });
      expect(classifyVariablesRestError(403).message).toMatch(/Enterprise/);
    });

    test('other statuses fall back to the general REST error taxonomy', () => {
      expect(classifyVariablesRestError(404)).toMatchObject({ kind: 'no-access' });
      expect(classifyVariablesRestError(null)).toMatchObject({ kind: 'network' });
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

    // AGU-47: grid rows surface the owner-written style description.
    test('captures the style description when present and non-blank', () => {
      const catalog = parseStylesCatalog({
        meta: {
          styles: [
            { key: 'g1', name: 'Grid iPhone 13 Mini', style_type: 'GRID', description: '4 columns, 16px gutter' },
            { key: 'g2', name: 'Grid Desktop', style_type: 'GRID', description: '   ' },
            { key: 'e1', name: 'Shadow/soft', style_type: 'EFFECT' }
          ]
        }
      });
      expect(catalog).toEqual([
        { key: 'g1', name: 'Grid iPhone 13 Mini', styleType: 'GRID', description: '4 columns, 16px gutter' },
        { key: 'g2', name: 'Grid Desktop', styleType: 'GRID' },
        { key: 'e1', name: 'Shadow/soft', styleType: 'EFFECT' }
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
