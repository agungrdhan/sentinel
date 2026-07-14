import type { HttpRequest } from './providers';

/**
 * P2 FR-11 (AGU-22): Figma REST access for reading the design system file
 * directly — the Plugin API cannot enumerate enabled libraries, the REST
 * API can read the DS file by key. Pure builders/parsers; the main thread
 * fetches, so the token travels only to api.figma.com over HTTPS.
 */

/**
 * Extract the file key from any figma.com file/design/proto/board URL,
 * or accept a bare key. Returns null when nothing key-like is found.
 */
export function parseFigmaFileKey(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = /^https?:\/\/(?:www\.)?figma\.com\/(?:file|design|proto|board)\/([A-Za-z0-9]+)(?:[/?#]|$)/.exec(
    trimmed
  );
  if (urlMatch) return urlMatch[1];

  // Bare keys are alphanumeric; anything with separators is not a key.
  if (/^[A-Za-z0-9]{6,}$/.test(trimmed)) return trimmed;

  return null;
}

/** Name-only read: depth=1 keeps the payload minimal for Test Connection. */
export function buildFileNameRequest(fileKey: string, token: string): HttpRequest {
  return {
    url: `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=1`,
    method: 'GET',
    headers: { 'X-Figma-Token': token }
  };
}

export function parseFileName(response: unknown): string | null {
  const name = (response as { name?: unknown } | null)?.name;
  return typeof name === 'string' && name.length > 0 ? name : null;
}

export type FigmaRestErrorKind = 'invalid-token' | 'no-access' | 'rate-limited' | 'network' | 'server';

export interface FigmaRestError {
  kind: FigmaRestErrorKind;
  message: string;
  hint: string;
}

/** Map an HTTP status (null = fetch failed) to the FR-11 error taxonomy. */
export function classifyFigmaRestError(status: number | null): FigmaRestError {
  if (status === null) {
    return {
      kind: 'network',
      message: 'Could not reach the Figma API.',
      hint: 'Check your internet connection and any VPN/firewall, then try again.'
    };
  }
  if (status === 401 || status === 403) {
    return {
      kind: 'invalid-token',
      message: `Invalid token (${status}).`,
      hint: 'Create a personal access token in Figma → Settings → Security, with file read access.'
    };
  }
  if (status === 404) {
    return {
      kind: 'no-access',
      message: 'File not found or not accessible (404).',
      hint: 'Check the URL, and make sure the token owner can open the design system file.'
    };
  }
  if (status === 429) {
    return {
      kind: 'rate-limited',
      message: 'Rate limited by the Figma API (429).',
      hint: 'Wait a minute and try again.'
    };
  }
  return {
    kind: 'server',
    message: `Figma API error (${status}).`,
    hint: 'This is on Figma’s side — try again shortly.'
  };
}
