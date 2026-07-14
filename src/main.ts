/// <reference types="@figma/plugin-typings" />
import { toScannable, type FigmaLikeNode } from './core/adapter';
import {
  applyForeignViolations,
  attributeComponents,
  attributeStyles,
  collectBoundStyleUsages,
  type InstanceComponentInfo,
  type StyleInfo
} from './core/attribution';
import { scanConsistency } from './core/consistency';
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
  parseStylesCatalog,
  type DsCatalog
} from './core/figmarest';
import { normalizeLibraryLabel, summarizeIngestion } from './core/ingestion';
import {
  buildComponentRow,
  effectStyleRow,
  formatVariableValue,
  paintStyleRow,
  textStyleRow,
  type ComponentRow,
  type TokenRow
} from './core/inspection';
import { buildHeuristicPrompt, parseHeuristicResponse } from './core/heuristics';
import {
  buildEvalRequest,
  buildTestRequest,
  classifyProviderError,
  evalExportScale,
  maskKey,
  parseEvalText,
  parseProviderErrorMessage,
  PROVIDERS,
  type HttpRequest,
  type ProviderId
} from './core/providers';
import { recommendAll, type DsIndex } from './core/recommendations';
import { isEvaluationTarget, listScreens } from './core/selection';
import type { ConsistencyResult, ScannableNode } from './core/types';
import { scanWcag } from './core/wcag';
import type { PluginToUi, ScreenItem, UiToPlugin } from './shared/messages';

figma.showUI(__html__, { width: 380, height: 600 });

const post = (message: PluginToUi) => figma.ui.postMessage(message);

/** FR-01 NFR: counts must be reported within 5 seconds. */
const INGESTION_BUDGET_MS = 5000;
const INSPECTION_BUDGET_MS = 10000;
/** Cap variable-value imports so huge libraries stay responsive. */
const VARIABLE_VALUE_CAP = 100;
/** Cap thumbnail exports; more screens than this still list, unthumbed. */
const THUMBNAIL_CAP = 12;
const THUMBNAIL_WIDTH_PX = 320;

function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000}s.`)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/** Local components, excluding variants that already belong to a set. */
function localComponents(): (ComponentNode | ComponentSetNode)[] {
  return figma.currentPage
    .findAllWithCriteria({ types: ['COMPONENT', 'COMPONENT_SET'] })
    .filter((node) => node.parent?.type !== 'COMPONENT_SET');
}

/** Caps keep the usage scan inside the 5s ingestion budget (AGU-20). */
const USAGE_SCAN_NODE_CAP = 800;
const USAGE_SCAN_STYLE_LOOKUP_CAP = 60;
const USAGE_SCAN_INSTANCE_CAP = 60;

const STYLE_ID_KEYS = ['fillStyleId', 'strokeStyleId', 'textStyleId', 'effectStyleId'] as const;

/**
 * AGU-20: the Plugin API cannot enumerate enabled libraries — variable
 * collections are the only listable signal. Styles/components-only libraries
 * (no published variables) are detected by what the file actually uses:
 * bound styles that resolve to remote styles, and instances of remote
 * components.
 */
async function scanRemoteUsage(): Promise<{ styles: number; components: number }> {
  const nodes = figma.currentPage.findAll(() => true).slice(0, USAGE_SCAN_NODE_CAP);

  const styleIds = new Set<string>();
  for (const node of nodes) {
    for (const key of STYLE_ID_KEYS) {
      const value = (node as unknown as Record<string, unknown>)[key];
      if (typeof value === 'string' && value) styleIds.add(value);
      if (styleIds.size >= USAGE_SCAN_STYLE_LOOKUP_CAP) break;
    }
    if (styleIds.size >= USAGE_SCAN_STYLE_LOOKUP_CAP) break;
  }

  let remoteStyles = 0;
  for (const id of styleIds) {
    try {
      const style = await figma.getStyleByIdAsync(id);
      if (style?.remote) remoteStyles += 1;
    } catch {
      // Dangling style id — ignore.
    }
  }

  let remoteComponents = 0;
  const instances = figma.currentPage
    .findAllWithCriteria({ types: ['INSTANCE'] })
    .slice(0, USAGE_SCAN_INSTANCE_CAP);
  for (const instance of instances) {
    try {
      const main = await instance.getMainComponentAsync();
      if (main?.remote) remoteComponents += 1;
    } catch {
      // Broken instance — ignore.
    }
  }

  return { styles: remoteStyles, components: remoteComponents };
}

/**
 * AGU-21: user-provided library name, stored on figma.root plugin data —
 * file-scoped, so it survives reopen and is shared with file collaborators.
 * Needed because Figma exposes no name for variable-less libraries.
 */
const LIBRARY_LABEL_KEY = 'sentinel.libraryLabel';

function postLibraryLabel(): void {
  const stored = figma.root.getPluginData(LIBRARY_LABEL_KEY);
  post({ type: 'library-label', label: stored || null });
}

function setLibraryLabel(raw: string): void {
  const label = normalizeLibraryLabel(raw);
  figma.root.setPluginData(LIBRARY_LABEL_KEY, label ?? '');
  post({ type: 'library-label', label });
}

/**
 * AGU-33: a user-initiated re-check must be perceivable. Ingestion often
 * finishes in ~300ms, making the loading state an imperceptible flash and
 * the click feel ignored — hold the loading state to at least this long.
 */
const MIN_VISIBLE_RECHECK_MS = 500;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function runIngestion(userInitiated = false): Promise<void> {
  post({ type: 'ingestion:loading' });
  postLibraryLabel();
  const startedAt = Date.now();
  try {
    const summary = await withTimeout(
      (async () => {
        const [collections, paintStyles, textStyles, effectStyles, remoteUsage] = await Promise.all([
          figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync(),
          figma.getLocalPaintStylesAsync(),
          figma.getLocalTextStylesAsync(),
          figma.getLocalEffectStylesAsync(),
          scanRemoteUsage()
        ]);
        return summarizeIngestion({
          libraryCollections: collections.map((c) => ({ name: c.name, libraryName: c.libraryName })),
          localPaintStyles: paintStyles.map((s) => ({ name: s.name })),
          localTextStyles: textStyles.map((s) => ({ name: s.name })),
          localEffectStyles: effectStyles.map((s) => ({ name: s.name })),
          localComponents: localComponents().map((c) => ({ name: c.name })),
          remoteStylesInUse: remoteUsage.styles,
          remoteComponentsInUse: remoteUsage.components
        });
      })(),
      INGESTION_BUDGET_MS,
      'Reading the design system'
    );
    const elapsedMs = Date.now() - startedAt;
    if (userInitiated && elapsedMs < MIN_VISIBLE_RECHECK_MS) {
      await sleep(MIN_VISIBLE_RECHECK_MS - elapsedMs);
    }
    post({ type: 'ingestion:result', summary, elapsedMs });
  } catch (error) {
    post({ type: 'ingestion:error', message: errorMessage(error, 'Could not read the design system.') });
  }
  // FR-12: the REST catalog follows separately so the 5s counts budget holds.
  // User-initiated re-checks also bypass the catalog cache.
  void refreshDsCatalog(userInitiated);
}

interface LibraryVariableValue {
  name: string;
  resolvedType: string;
  /** Default-mode value; undefined when capped or import failed. */
  value: unknown;
}

/** Library variables with default-mode values (import capped). */
async function collectLibraryVariables(): Promise<LibraryVariableValue[]> {
  const result: LibraryVariableValue[] = [];
  const defaultModeByCollection = new Map<string, string>();
  let imported = 0;

  const collections = await figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
  for (const collection of collections) {
    const variables = await figma.teamLibrary.getVariablesInLibraryCollectionAsync(collection.key);
    for (const variable of variables) {
      if (imported >= VARIABLE_VALUE_CAP) {
        result.push({ name: variable.name, resolvedType: variable.resolvedType, value: undefined });
        continue;
      }
      imported += 1;
      try {
        const local = await figma.variables.importVariableByKeyAsync(variable.key);
        let modeId = defaultModeByCollection.get(local.variableCollectionId);
        if (!modeId) {
          const owner = await figma.variables.getVariableCollectionByIdAsync(local.variableCollectionId);
          modeId = owner?.modes[0]?.modeId ?? '';
          defaultModeByCollection.set(local.variableCollectionId, modeId);
        }
        result.push({
          name: variable.name,
          resolvedType: variable.resolvedType,
          value: local.valuesByMode[modeId]
        });
      } catch {
        result.push({ name: variable.name, resolvedType: variable.resolvedType, value: undefined });
      }
    }
  }
  return result;
}

/** FR-02: library variable tokens with default-mode values (capped). */
async function libraryTokenRows(): Promise<TokenRow[]> {
  const variables = await collectLibraryVariables();
  return variables.map((variable) => ({
    name: variable.name,
    type: variable.resolvedType,
    ...formatVariableValue(variable.resolvedType, variable.value)
  }));
}

/** FR-05: structured DS values for nearest-match recommendations.
 *  P2 FR-13: the REST catalog enriches components/text styles to full scope. */
async function collectDsIndex(catalog: DsCatalog | null): Promise<DsIndex> {
  const [variables, paintStyles, textStyles] = await Promise.all([
    collectLibraryVariables(),
    figma.getLocalPaintStylesAsync(),
    figma.getLocalTextStylesAsync()
  ]);

  const colors: DsIndex['colors'] = [];
  const numbers: DsIndex['numbers'] = [];
  for (const variable of variables) {
    if (variable.resolvedType === 'COLOR') {
      const formatted = formatVariableValue('COLOR', variable.value);
      if (formatted.color) colors.push({ name: variable.name, hex: formatted.color });
    } else if (variable.resolvedType === 'FLOAT' && typeof variable.value === 'number') {
      numbers.push({ name: variable.name, value: variable.value });
    }
  }
  for (const style of paintStyles) {
    const row = paintStyleRow(style);
    if (row.color) colors.push({ name: style.name, hex: row.color });
  }

  return {
    colors,
    numbers,
    components: [
      ...localComponents().map((c) => ({ name: c.name })),
      ...(catalog ? [...catalog.componentSets, ...catalog.components].map((c) => ({ name: c.name })) : [])
    ],
    textStyles: [
      ...textStyles.map((s) => ({ name: s.name })),
      ...(catalog ? catalog.styles.filter((s) => s.styleType === 'TEXT').map((s) => ({ name: s.name })) : [])
    ]
  };
}

/** Stored catalog for the configured source (freshness not required to scan). */
async function loadCachedCatalog(): Promise<DsCatalog | null> {
  const source = await loadDsSource();
  if (!source) return null;
  const cached = (await figma.clientStorage.getAsync(DS_CATALOG_KEY)) as DsCatalog | undefined;
  return cached && cached.fileKey === source.fileKey ? cached : null;
}

async function runInspection(): Promise<void> {
  post({ type: 'inspection:loading' });
  try {
    const { tokens, components } = await withTimeout(
      (async () => {
        const [variableRows, paintStyles, textStyles, effectStyles] = await Promise.all([
          libraryTokenRows(),
          figma.getLocalPaintStylesAsync(),
          figma.getLocalTextStylesAsync(),
          figma.getLocalEffectStylesAsync()
        ]);
        const styleRows = [
          ...paintStyles.map((s) => paintStyleRow(s)),
          ...textStyles.map((s) => textStyleRow(s)),
          ...effectStyles.map((s) => effectStyleRow(s))
        ];
        const componentRows: ComponentRow[] = localComponents().map((node) =>
          buildComponentRow({
            name: node.name,
            key: node.key,
            variantGroupProperties:
              node.type === 'COMPONENT_SET' ? node.variantGroupProperties : undefined
          })
        );
        return { tokens: [...variableRows, ...styleRows], components: componentRows };
      })(),
      INSPECTION_BUDGET_MS,
      'Reading tokens and components'
    );
    post({ type: 'inspection:result', tokens, components });
  } catch (error) {
    post({ type: 'inspection:error', message: errorMessage(error, 'Could not read token details.') });
  }
}

async function runScreensList(): Promise<void> {
  post({ type: 'screens:loading' });
  try {
    const refs = listScreens(figma.currentPage.children);
    const screens: ScreenItem[] = [];
    for (const [index, ref] of refs.entries()) {
      let thumbnail: Uint8Array | null = null;
      if (index < THUMBNAIL_CAP) {
        try {
          const node = (await figma.getNodeByIdAsync(ref.id)) as SceneNode | null;
          if (node && 'exportAsync' in node) {
            thumbnail = await node.exportAsync({
              format: 'PNG',
              constraint: { type: 'WIDTH', value: THUMBNAIL_WIDTH_PX }
            });
          }
        } catch {
          thumbnail = null;
        }
      }
      screens.push({ id: ref.id, name: ref.name, thumbnail });
    }
    post({ type: 'screens:result', screens });
  } catch (error) {
    post({ type: 'screens:error', message: errorMessage(error, 'Could not list the frames on this page.') });
  }
}

async function selectScreen(id: string): Promise<void> {
  const node = (await figma.getNodeByIdAsync(id)) as SceneNode | null;
  if (!node) return;
  figma.currentPage.selection = [node];
  figma.viewport.scrollAndZoomIntoView([node]);
  // selectionchange fires and reports back to the UI.
}

function selectedFrame(): SceneNode | null {
  const [first] = figma.currentPage.selection;
  if (!first) return null;
  return isEvaluationTarget({ type: first.type, parentType: first.parent?.type }) ? first : null;
}

function reportSelection(): void {
  const frame = selectedFrame();
  post({
    type: 'selection',
    selection: { frameId: frame ? frame.id : null, frameName: frame ? frame.name : null }
  });
}

/* ---------------- FR-10: settings (clientStorage only) ---------------- */

const SETTINGS_KEY = 'sentinel.settings';
const CONSENT_KEY = 'sentinel.aiConsent';

interface StoredSettings {
  provider: ProviderId;
  key: string;
}

async function loadSettings(): Promise<StoredSettings | null> {
  const stored = (await figma.clientStorage.getAsync(SETTINGS_KEY)) as StoredSettings | undefined;
  return stored && stored.key ? stored : null;
}

/* ---- P2 FR-11: design-system source (REST file URL + token) ---- */

const DS_SOURCE_KEY = 'sentinel.dsSource';

interface StoredDsSource {
  fileKey: string;
  fileName: string;
  token: string;
}

async function loadDsSource(): Promise<StoredDsSource | null> {
  const stored = (await figma.clientStorage.getAsync(DS_SOURCE_KEY)) as StoredDsSource | undefined;
  return stored && stored.token && stored.fileKey ? stored : null;
}

async function postSettingsState(): Promise<void> {
  const [stored, dsSource] = await Promise.all([loadSettings(), loadDsSource()]);
  post({
    type: 'settings:state',
    settings: {
      provider: stored?.provider ?? 'anthropic',
      maskedKey: stored ? maskKey(stored.key) : null,
      dsSource: dsSource
        ? {
            fileKey: dsSource.fileKey,
            fileName: dsSource.fileName,
            maskedToken: maskKey(dsSource.token)
          }
        : null
    }
  });
}

/** Verify URL + token against the Figma API; persist only when both work. */
async function testAndSaveDsSource(url: string, token: string): Promise<void> {
  post({ type: 'ds-source:testing' });
  const fileKey = parseFigmaFileKey(url);
  if (!fileKey) {
    post({
      type: 'ds-source:test-result',
      ok: false,
      message: 'That doesn’t look like a Figma file URL.',
      hint: 'Paste the design system file’s URL, e.g. https://www.figma.com/design/<key>/<name>.'
    });
    return;
  }
  const { status, json } = await doFetch(buildFileNameRequest(fileKey, token.trim()));
  if (status !== null && status >= 200 && status < 300) {
    const fileName = parseFileName(json);
    if (!fileName) {
      post({
        type: 'ds-source:test-result',
        ok: false,
        message: 'The Figma API returned an unexpected response.',
        hint: 'Try again — if it persists, re-check the file URL.'
      });
      return;
    }
    await figma.clientStorage.setAsync(DS_SOURCE_KEY, { fileKey, fileName, token: token.trim() });
    await postSettingsState();
    post({ type: 'ds-source:test-result', ok: true, message: `Connected — reading “${fileName}”. Source saved.` });
    void refreshDsCatalog();
  } else {
    const error = classifyFigmaRestError(status);
    post({ type: 'ds-source:test-result', ok: false, message: error.message, hint: error.hint });
  }
}

async function clearDsSource(): Promise<void> {
  await figma.clientStorage.deleteAsync(DS_SOURCE_KEY);
  await figma.clientStorage.deleteAsync(DS_CATALOG_KEY);
  post({ type: 'ds-catalog:result', catalog: null, fromCache: false });
  await postSettingsState();
}

/* ---- P2 FR-12: full published catalog (name + styles + components) ---- */

const DS_CATALOG_KEY = 'sentinel.dsCatalog';
const CATALOG_TIMEOUT_MS = 15000;

async function fetchDsCatalog(source: StoredDsSource): Promise<DsCatalog> {
  const [nameRes, stylesRes, componentsRes, setsRes] = await Promise.all([
    doFetch(buildFileNameRequest(source.fileKey, source.token)),
    doFetch(buildStylesRequest(source.fileKey, source.token)),
    doFetch(buildComponentsRequest(source.fileKey, source.token)),
    doFetch(buildComponentSetsRequest(source.fileKey, source.token))
  ]);
  for (const response of [nameRes, stylesRes, componentsRes, setsRes]) {
    if (response.status === null || response.status < 200 || response.status >= 300) {
      const error = classifyFigmaRestError(response.status);
      throw new Error(`${error.message} ${error.hint}`);
    }
  }
  return {
    fileKey: source.fileKey,
    fileName: parseFileName(nameRes.json) ?? source.fileName,
    fetchedAt: Date.now(),
    styles: parseStylesCatalog(stylesRes.json),
    components: parseComponentsCatalog(componentsRes.json),
    componentSets: parseComponentsCatalog(setsRes.json)
  };
}

/**
 * Read (or reuse) the DS catalog. Failures degrade to the Plugin-API
 * signals with a notice — never a hard ingestion failure (AGU-23 AC).
 */
async function refreshDsCatalog(force = false): Promise<void> {
  const source = await loadDsSource();
  if (!source) return;

  const cached = (await figma.clientStorage.getAsync(DS_CATALOG_KEY)) as DsCatalog | undefined;
  // A user-initiated re-check (AGU-32) must bypass the cache — "re-check"
  // that serves 15-minute-old data would be the staleness bug again.
  if (!force && cached && cached.fileKey === source.fileKey && isCatalogFresh(cached.fetchedAt, Date.now())) {
    post({ type: 'ds-catalog:result', catalog: cached, fromCache: true });
    return;
  }

  try {
    const catalog = await withTimeout(
      fetchDsCatalog(source),
      CATALOG_TIMEOUT_MS,
      'Reading the design system catalog'
    );
    await figma.clientStorage.setAsync(DS_CATALOG_KEY, catalog);
    post({ type: 'ds-catalog:result', catalog, fromCache: false });
  } catch (error) {
    post({
      type: 'ds-catalog:error',
      message: errorMessage(error, 'Could not read the design system catalog.'),
      hint: 'Showing Plugin-API detection instead — check the DS source in Settings.'
    });
  }
}

interface FetchOutcome {
  status: number | null;
  json: unknown;
}

async function doFetch(request: HttpRequest): Promise<FetchOutcome> {
  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body
    });
    const json = await response.json().catch(() => null);
    return { status: response.status, json };
  } catch {
    return { status: null, json: null };
  }
}

/** Test the key against the provider; persist only when it works. */
async function testAndSave(provider: ProviderId, key: string): Promise<void> {
  post({ type: 'settings:testing' });
  const { status, json } = await doFetch(buildTestRequest(provider, key));
  if (status !== null && status >= 200 && status < 300) {
    await figma.clientStorage.setAsync(SETTINGS_KEY, { provider, key });
    await postSettingsState();
    const label = PROVIDERS.find((p) => p.id === provider)?.label ?? provider;
    post({ type: 'settings:test-result', ok: true, message: `Connected — ${label} reachable. Key saved.` });
  } else {
    const error = classifyProviderError(status);
    const providerMessage = parseProviderErrorMessage(json);
    post({
      type: 'settings:test-result',
      ok: false,
      message: providerMessage ? `${error.message} ${providerMessage}` : error.message,
      hint: error.hint
    });
  }
}

async function clearSettings(): Promise<void> {
  await figma.clientStorage.deleteAsync(SETTINGS_KEY);
  await postSettingsState();
}

/* ---------------- FR-04 + FR-07: evaluation pipeline ---------------- */

const HEURISTIC_TIMEOUT_MS = 90000;
/** Providers reject oversized payloads; stay well under (AGU-34). */
const EVAL_MAX_IMAGE_BYTES = 4.5 * 1024 * 1024;

/** Frame of the evaluation in flight, for consent + retry. */
let pendingHeuristicFrameId: string | null = null;

async function runHeuristics(frame: SceneNode, settings: StoredSettings): Promise<void> {
  post({ type: 'heuristic:running' });
  try {
    // AGU-34: bound the LONG edge (a fixed width let tall frames exceed
    // provider dimension limits), and halve once more if the payload is
    // still over the size ceiling.
    let scale = evalExportScale(frame.width, frame.height);
    let bytes = await (frame as ExportMixin).exportAsync({
      format: 'PNG',
      constraint: { type: 'SCALE', value: scale }
    });
    if (bytes.length > EVAL_MAX_IMAGE_BYTES) {
      scale = scale / 2;
      bytes = await (frame as ExportMixin).exportAsync({
        format: 'PNG',
        constraint: { type: 'SCALE', value: scale }
      });
    }
    const imageBase64 = figma.base64Encode(bytes);
    const request = buildEvalRequest(settings.provider, settings.key, imageBase64, buildHeuristicPrompt());
    const { status, json } = await withTimeout(doFetch(request), HEURISTIC_TIMEOUT_MS, 'The AI evaluation');

    if (status === null || status < 200 || status >= 300) {
      const error = classifyProviderError(status);
      const providerMessage = parseProviderErrorMessage(json);
      post({
        type: 'heuristic:error',
        message: providerMessage ? `${error.message} ${providerMessage}` : error.message,
        hint: error.hint
      });
      return;
    }
    const text = parseEvalText(settings.provider, json);
    if (text === null) {
      post({
        type: 'heuristic:error',
        message: 'The provider returned an unexpected response.',
        hint: 'Retry — AI output varies between runs.'
      });
      return;
    }
    const parsed = parseHeuristicResponse(text);
    if (!parsed.ok) {
      post({ type: 'heuristic:error', message: parsed.error, hint: 'Retry — AI output varies between runs.' });
      return;
    }
    post({ type: 'heuristic:result', evaluation: parsed.evaluation });
  } catch (error) {
    post({
      type: 'heuristic:error',
      message: errorMessage(error, 'The AI evaluation failed.'),
      hint: 'Retry, or check your key in Settings.'
    });
  }
}

async function startHeuristicsForFrame(frame: SceneNode): Promise<void> {
  pendingHeuristicFrameId = frame.id;
  const settings = await loadSettings();
  if (!settings) {
    post({ type: 'heuristic:skipped', reason: 'not-configured' });
    return;
  }
  const consent = (await figma.clientStorage.getAsync(CONSENT_KEY)) as boolean | undefined;
  if (!consent) {
    // NFR: the user is informed before the screen image is first sent.
    const label = PROVIDERS.find((p) => p.id === settings.provider)?.label ?? settings.provider;
    post({ type: 'heuristic:consent-needed', providerLabel: label });
    return;
  }
  await runHeuristics(frame, settings);
}

async function resumeHeuristics(): Promise<void> {
  if (!pendingHeuristicFrameId) return;
  const frame = (await figma.getNodeByIdAsync(pendingHeuristicFrameId)) as SceneNode | null;
  const settings = await loadSettings();
  if (!frame || !settings) {
    post({ type: 'heuristic:skipped', reason: 'not-configured' });
    return;
  }
  await runHeuristics(frame, settings);
}

/** Caps keep the attribution pass responsive on large screens (FR-13). */
const ATTRIBUTION_STYLE_CAP = 100;
const ATTRIBUTION_INSTANCE_CAP = 100;

async function attributeAgainstCatalog(
  result: ConsistencyResult,
  scannable: ScannableNode,
  frame: SceneNode,
  catalog: DsCatalog
): Promise<ConsistencyResult> {
  const styleKeys = new Set(catalog.styles.map((s) => s.key));
  const componentKeys = new Set([...catalog.components, ...catalog.componentSets].map((c) => c.key));

  // Styles: resolve each unique bound style id once.
  const usages = collectBoundStyleUsages(scannable);
  const uniqueIds = [...new Set(usages.map((u) => u.styleId))].slice(0, ATTRIBUTION_STYLE_CAP);
  const infoById: Record<string, StyleInfo | undefined> = {};
  for (const id of uniqueIds) {
    try {
      const style = await figma.getStyleByIdAsync(id);
      if (style) infoById[id] = { key: style.key, name: style.name, remote: style.remote };
    } catch {
      // Dangling style id — leave unresolved (neither attributed nor flagged).
    }
  }
  const styleResult = attributeStyles(usages, infoById, styleKeys);

  // Components: resolve each instance's main component (variant or set key).
  const instances =
    'findAllWithCriteria' in frame
      ? (frame as FrameNode).findAllWithCriteria({ types: ['INSTANCE'] }).slice(0, ATTRIBUTION_INSTANCE_CAP)
      : [];
  const entries: InstanceComponentInfo[] = [];
  for (const instance of instances) {
    try {
      const main = await instance.getMainComponentAsync();
      if (!main) continue;
      const set = main.parent?.type === 'COMPONENT_SET' ? main.parent : null;
      // Catalog membership may be recorded under the variant key or the set key.
      const key = componentKeys.has(main.key) ? main.key : (set?.key ?? main.key);
      entries.push({
        nodeId: instance.id,
        nodeName: instance.name,
        key,
        name: set ? set.name : main.name,
        remote: main.remote
      });
    } catch {
      // Broken instance — skip.
    }
  }
  const componentResult = attributeComponents(entries, componentKeys);

  const merged = applyForeignViolations(result, [...styleResult.violations, ...componentResult.violations]);
  merged.attributions = [...styleResult.attributions, ...componentResult.attributions];
  return merged;
}

/** FR-08: while an evaluation runs, re-submits are ignored. */
let evaluationInFlight = false;

async function runEvaluation(): Promise<void> {
  if (evaluationInFlight) return;
  const frame = selectedFrame();
  if (!frame) {
    post({ type: 'scan:error', message: 'Select a frame to evaluate.' });
    return;
  }
  evaluationInFlight = true;
  post({ type: 'scan:running', frameName: frame.name });
  try {
    // Deterministic analyses first — never blocked by the AI path.
    try {
      const scannable = toScannable(frame as unknown as FigmaLikeNode, figma.mixed);
      let result = scanConsistency(scannable);
      const catalog = await loadCachedCatalog();

      // P2 FR-13: key-exact attribution against the REST catalog (best-effort).
      if (catalog) {
        try {
          result = await attributeAgainstCatalog(result, scannable, frame, catalog);
        } catch {
          // Attribution is additive; the base scan result stands without it.
        }
      }

      // FR-05: attach nearest-DS-match recommendations (best-effort).
      try {
        const dsIndex = await collectDsIndex(catalog);
        result.violations = recommendAll(result.violations, dsIndex);
      } catch {
        // Recommendations are additive; the scan result stands without them.
      }
      post({ type: 'scan:result', frameName: frame.name, result });

      // FR-06: WCAG checks what the user actually ships, instances included.
      const wcag = scanWcag(
        toScannable(frame as unknown as FigmaLikeNode, figma.mixed, { descendIntoInstances: true })
      );
      post({ type: 'wcag:result', result: wcag });
    } catch (error) {
      post({ type: 'scan:error', message: errorMessage(error, 'The scan failed unexpectedly.') });
      return;
    }
    await startHeuristicsForFrame(frame);
  } finally {
    evaluationInFlight = false;
  }
}

figma.ui.onmessage = (message: UiToPlugin) => {
  switch (message.type) {
    case 'ingestion:retry':
      // User-initiated: re-read everything, including the REST catalog.
      void runIngestion(true);
      break;
    case 'library-label:set':
      setLibraryLabel(message.label);
      break;
    case 'inspection:load':
      void runInspection();
      break;
    case 'screens:list':
      void runScreensList();
      break;
    case 'screens:select':
      void selectScreen(message.id);
      break;
    case 'scan:run':
      void runEvaluation();
      break;
    case 'settings:get':
      void postSettingsState();
      break;
    case 'settings:save-and-test':
      void testAndSave(message.provider, message.key);
      break;
    case 'settings:clear':
      void clearSettings();
      break;
    case 'ds-source:save-and-test':
      void testAndSaveDsSource(message.url, message.token);
      break;
    case 'ds-source:clear':
      void clearDsSource();
      break;
    case 'heuristic:consent':
      if (message.granted) {
        void figma.clientStorage.setAsync(CONSENT_KEY, true).then(resumeHeuristics);
      } else {
        post({ type: 'heuristic:skipped', reason: 'declined' });
      }
      break;
    case 'heuristic:retry':
      void resumeHeuristics();
      break;
  }
};

figma.on('selectionchange', reportSelection);

// AGU-35: no auto-ingestion at launch — the flow starts at the welcome
// screen and ingestion runs when the user passes the source step
// ('ingestion:retry', which also bypasses the catalog cache).
reportSelection();
