import type { LineHeightLike, PaintLike } from './inspection';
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
  /** AGU-45: TEXT styles only - typography read via Plugin-API import
      (the REST /styles endpoint carries no values); absent when the
      import failed, was capped, or the catalog predates the field. */
  fontSize?: number;
  lineHeight?: LineHeightLike;
  /** AGU-47: the owner-written style description from the REST catalog;
      absent when blank or the catalog predates the field. */
  description?: string;
  /** AGU-50: FILL styles only - slim paint data read via Plugin-API import
      (solid color/opacity or gradient stops); absent when unimported. */
  paints?: PaintLike[];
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
  /** AGU-41: real Variables (values resolved), when the REST call succeeded. */
  variables: CatalogVariable[];
  /** Non-fatal reason `variables` is empty (e.g. plan-restricted); null when fine. */
  variablesNotice?: { message: string; hint: string } | null;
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

/**
 * AGU-41: real Figma Variables, distinct from Styles - Figma restricts this
 * endpoint to Enterprise-org file owners, so callers must treat its failure
 * as a soft "unavailable" rather than a broken catalog (see
 * classifyVariablesRestError).
 */
export function buildVariablesRequest(fileKey: string, token: string): HttpRequest {
  return {
    url: `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}/variables/local`,
    method: 'GET',
    headers: restHeaders(token)
  };
}

export interface CatalogVariable {
  name: string;
  resolvedType: string;
  /** Resolved default-mode value (RGBA object / number / string / boolean);
      undefined when an alias chain couldn't be resolved. */
  value: unknown;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Resolves one level of VARIABLE_ALIAS chains via the collection's default mode. */
export function parseVariablesCatalog(response: unknown): CatalogVariable[] {
  const meta = (response as any)?.meta;
  const rawVariables = meta?.variables;
  const rawCollections = meta?.variableCollections;
  if (
    !rawVariables ||
    typeof rawVariables !== 'object' ||
    !rawCollections ||
    typeof rawCollections !== 'object'
  ) {
    return [];
  }

  const defaultModeByCollection = new Map<string, string>();
  for (const [id, collection] of Object.entries(rawCollections as Record<string, any>)) {
    const defaultModeId =
      typeof collection?.defaultModeId === 'string'
        ? collection.defaultModeId
        : (typeof collection?.modes?.[0]?.modeId === 'string' ? collection.modes[0].modeId : null);
    if (defaultModeId) defaultModeByCollection.set(id, defaultModeId);
  }

  const variables = rawVariables as Record<string, any>;
  const MAX_ALIAS_DEPTH = 5;
  const resolveValue = (id: string, depth: number): unknown => {
    if (depth > MAX_ALIAS_DEPTH) return undefined;
    const variable = variables[id];
    const modeId = defaultModeByCollection.get(variable?.variableCollectionId);
    const raw = modeId ? variable?.valuesByMode?.[modeId] : undefined;
    if (raw && typeof raw === 'object' && raw.type === 'VARIABLE_ALIAS') {
      return typeof raw.id === 'string' ? resolveValue(raw.id, depth + 1) : undefined;
    }
    return raw;
  };

  const result: CatalogVariable[] = [];
  for (const [id, variable] of Object.entries(variables)) {
    if (typeof variable?.name !== 'string' || typeof variable?.resolvedType !== 'string') continue;
    result.push({ name: variable.name, resolvedType: variable.resolvedType, value: resolveValue(id, 0) });
  }
  return result;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseStylesCatalog(response: unknown): CatalogStyle[] {
  const items = (response as any)?.meta?.styles;
  if (!Array.isArray(items)) return [];
  return items
    .filter((s: any) => typeof s?.key === 'string' && typeof s?.name === 'string')
    .map((s: any) => {
      const description = typeof s.description === 'string' ? s.description.trim() : '';
      return {
        key: s.key,
        name: s.name,
        styleType: String(s.style_type ?? 'FILL'),
        ...(description ? { description } : {})
      };
    });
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

export type VariablesRestErrorKind = FigmaRestErrorKind | 'plan-restricted';

export interface VariablesRestError {
  kind: VariablesRestErrorKind;
  message: string;
  hint: string;
}

/**
 * AGU-41: the /variables/local endpoint 403s for tokens that work fine
 * against styles/components, because Figma restricts it to Enterprise-org
 * files - classifyFigmaRestError's generic "invalid token" message would be
 * actively misleading here.
 */
export function classifyVariablesRestError(status: number | null): VariablesRestError {
  if (status === 403) {
    return {
      kind: 'plan-restricted',
      message: 'Variable values need an Enterprise plan on this design system file.',
      hint: 'Showing published styles instead - or enable this library under Assets → Libraries in this file to read variable values locally.'
    };
  }
  return classifyFigmaRestError(status);
}
