import type { HttpRequest } from './providers';

/**
 * P2 FR-11 (AGU-22): Figma REST access for reading the design system file
 * directly - the Plugin API cannot enumerate enabled libraries, the REST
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

/** AGU-39: the file response's cover thumbnail (https-only, signed S3 URL). */
export function parseFileThumbnail(response: unknown): string | null {
  const url = (response as { thumbnailUrl?: unknown } | null)?.thumbnailUrl;
  return typeof url === 'string' && url.startsWith('https://') ? url : null;
}

/* ---- P2 FR-12 (AGU-23): full published catalog ---- */

export interface CatalogStyle {
  key: string;
  name: string;
  /** REST style_type: FILL | TEXT | EFFECT | GRID. */
  styleType: string;
}

export interface CatalogComponent {
  key: string;
  name: string;
}

/** The design system as read from the REST API. */
export interface DsCatalog {
  fileKey: string;
  fileName: string;
  /** Cover image of the DS file (signed, expiring URL); optional because
      catalogs cached before AGU-39 lack it. */
  thumbnailUrl?: string | null;
  fetchedAt: number;
  styles: CatalogStyle[];
  components: CatalogComponent[];
  componentSets: CatalogComponent[];
}

const restHeaders = (token: string) => ({ 'X-Figma-Token': token });

export function buildStylesRequest(fileKey: string, token: string): HttpRequest {
  return {
    url: `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/styles`,
    method: 'GET',
    headers: restHeaders(token)
  };
}

export function buildComponentsRequest(fileKey: string, token: string): HttpRequest {
  return {
    url: `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/components`,
    method: 'GET',
    headers: restHeaders(token)
  };
}

export function buildComponentSetsRequest(fileKey: string, token: string): HttpRequest {
  return {
    url: `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/component_sets`,
    method: 'GET',
    headers: restHeaders(token)
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseStylesCatalog(response: unknown): CatalogStyle[] {
  const items = (response as any)?.meta?.styles;
  if (!Array.isArray(items)) return [];
  return items
    .filter((s: any) => typeof s?.key === 'string' && typeof s?.name === 'string')
    .map((s: any) => ({ key: s.key, name: s.name, styleType: String(s.style_type ?? 'FILL') }));
}

/** Works for both /components and /component_sets envelopes. */
export function parseComponentsCatalog(response: unknown): CatalogComponent[] {
  const meta = (response as any)?.meta;
  const items = meta?.components ?? meta?.component_sets;
  if (!Array.isArray(items)) return [];
  return items
    .filter((c: any) => typeof c?.key === 'string' && typeof c?.name === 'string')
    .map((c: any) => ({ key: c.key, name: c.name }));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** 15-minute TTL: fresh enough for a working session, kind to rate limits. */
export const CATALOG_TTL_MS = 15 * 60 * 1000;

export function isCatalogFresh(fetchedAt: number | undefined, now: number): boolean {
  return typeof fetchedAt === 'number' && now - fetchedAt <= CATALOG_TTL_MS;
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
    hint: 'This is on Figma’s side - try again shortly.'
  };
}
