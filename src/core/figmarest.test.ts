import { describe, expect, test } from 'vitest';
import {
  buildFileNameRequest,
  classifyFigmaRestError,
  parseFigmaFileKey,
  parseFileName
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
