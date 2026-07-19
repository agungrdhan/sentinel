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
  buildVariablesRequest,
  classifyFigmaRestError,
  classifyVariablesRestError,
  isCatalogFresh,
  parseComponentsCatalog,
  parseFigmaFileKey,
  parseFileName,
  parseFileThumbnail,
  parseStylesCatalog,
  parseVariablesCatalog,
  type DsCatalog
} from './core/figmarest';
import { normalizeLibraryLabel, summarizeIngestion } from './core/ingestion';
import {
  buildComponentRow,
  effectStyleRow,
  formatVariableValue,
  paintStyleRow,
  textStyleRow,
  variableTypeLabel,
  type ComponentRow,
  type PaintLike,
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
import { classifyParts, type PartCandidate, type PartRef } from './core/parts';
import { recommendAll, type DsIndex } from './core/recommendations';
import { isEvaluationTarget, listScreens } from './core/selection';
import type { ConsistencyResult, ScannableNode } from './core/types';
import { scanWcag } from './core/wcag';
import type { PartItem, PluginToUi, RemarkItem, ScreenItem, UiToPlugin } from './shared/messages';

// AGU-39: the Preps designs are built at 1250×889 - the window matches the
// mocks 1:1 (owner decision), so typography renders at its drawn size.
figma.showUI(__html__, { width: 1250, height: 889 });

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
 * AGU-20: the Plugin API cannot enumerate enabled libraries - variable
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
      // Dangling style id - ignore.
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
      // Broken instance - ignore.
    }
  }

  return { styles: remoteStyles, components: remoteComponents };
}

/**
 * AGU-21: user-provided library name, stored on figma.root plugin data -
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
 * the click feel ignored - hold the loading state to at least this long.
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

/**
 * AGU-42: a semantic variable (e.g. "base/primary") commonly holds a
 * VARIABLE_ALIAS pointing at a primitive variable in another collection
 * rather than a literal value - resolve the chain (depth-capped) so
 * aliased library variables render their real value instead of a dash.
 */
const MAX_LOCAL_ALIAS_DEPTH = 5;

async function resolveLocalVariableValue(
  id: string,
  defaultModeByCollection: Map<string, string>,
  depth: number
): Promise<unknown> {
  if (depth > MAX_LOCAL_ALIAS_DEPTH) return undefined;
  let variable: Variable | null;
  try {
    variable = await figma.variables.getVariableByIdAsync(id);
  } catch {
    return undefined;
  }
  if (!variable) return undefined;

  let modeId = defaultModeByCollection.get(variable.variableCollectionId);
  if (!modeId) {
    const owner = await figma.variables.getVariableCollectionByIdAsync(variable.variableCollectionId);
    modeId = owner?.modes[0]?.modeId ?? '';
    defaultModeByCollection.set(variable.variableCollectionId, modeId);
  }
  const raw = modeId ? variable.valuesByMode[modeId] : undefined;
  if (raw && typeof raw === 'object' && (raw as { type?: string }).type === 'VARIABLE_ALIAS') {
    const aliasId = (raw as { id?: string }).id;
    return typeof aliasId === 'string'
      ? resolveLocalVariableValue(aliasId, defaultModeByCollection, depth + 1)
      : undefined;
  }
  return raw;
}

/** Library variables with default-mode values (import capped, aliases resolved). */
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
        const value = await resolveLocalVariableValue(local.id, defaultModeByCollection, 0);
        result.push({ name: variable.name, resolvedType: variable.resolvedType, value });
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
    // AGU-41: the same label the REST catalog path uses, so the UI can
    // recognize (and dedupe) a variable row regardless of which source read it.
    type: variableTypeLabel(variable.resolvedType),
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

/* ---- AGU-54/AGU-56: complementary files - a template compilation and an
   icons library. Their published components extend the recognized set for
   attribution/parts classification, but they are never read into Inspect
   (the main DS link stays the single inspection source). ---- */

type ComplementaryKind = 'template' | 'icons';

const COMPLEMENTARY_STORAGE: Record<
  ComplementaryKind,
  { source: string; catalog: string; label: string }
> = {
  template: { source: 'sentinel.templateSource', catalog: 'sentinel.templateCatalog', label: 'Template' },
  icons: { source: 'sentinel.iconsSource', catalog: 'sentinel.iconsCatalog', label: 'Icons library' }
};

interface ComplementarySource {
  fileKey: string;
  fileName: string;
}

interface ComplementaryCatalog {
  fileKey: string;
  fetchedAt: number;
  components: { key: string; name: string }[];
  componentSets: { key: string; name: string }[];
}

const complementaryTesting = (kind: ComplementaryKind): PluginToUi =>
  kind === 'template' ? { type: 'template-source:testing' } : { type: 'icons-source:testing' };

const complementaryResult = (
  kind: ComplementaryKind,
  ok: boolean,
  message: string,
  hint?: string
): PluginToUi =>
  kind === 'template'
    ? { type: 'template-source:test-result', ok, message, hint }
    : { type: 'icons-source:test-result', ok, message, hint };

async function loadComplementarySource(kind: ComplementaryKind): Promise<ComplementarySource | null> {
  const stored = (await figma.clientStorage.getAsync(COMPLEMENTARY_STORAGE[kind].source)) as
    | ComplementarySource
    | undefined;
  return stored && stored.fileKey ? stored : null;
}

async function loadComplementaryCatalog(kind: ComplementaryKind): Promise<ComplementaryCatalog | null> {
  const source = await loadComplementarySource(kind);
  if (!source) return null;
  const cached = (await figma.clientStorage.getAsync(COMPLEMENTARY_STORAGE[kind].catalog)) as
    | ComplementaryCatalog
    | undefined;
  return cached && cached.fileKey === source.fileKey ? cached : null;
}

/** Published component/set keys from every complementary file. */
async function complementaryComponentKeys(): Promise<string[]> {
  const keys: string[] = [];
  for (const kind of ['template', 'icons'] as ComplementaryKind[]) {
    const catalog = await loadComplementaryCatalog(kind);
    if (catalog) {
      keys.push(...[...catalog.components, ...catalog.componentSets].map((c) => c.key));
    }
  }
  return keys;
}

async function testAndSaveComplementarySource(kind: ComplementaryKind, url: string): Promise<void> {
  post(complementaryTesting(kind));
  const { label } = COMPLEMENTARY_STORAGE[kind];
  const fileKey = parseFigmaFileKey(url);
  if (!fileKey) {
    post(
      complementaryResult(
        kind,
        false,
        'That doesn’t look like a Figma file URL.',
        'Paste the file’s URL, e.g. https://www.figma.com/design/<key>/<name>.'
      )
    );
    return;
  }
  const token = await loadFigmaToken();
  if (!token) {
    post(
      complementaryResult(
        kind,
        false,
        'No Figma personal access token saved yet.',
        'Open Settings (gear) and save your token first.'
      )
    );
    return;
  }
  const [nameRes, componentsRes, setsRes] = await Promise.all([
    doFetch(buildFileNameRequest(fileKey, token)),
    doFetch(buildComponentsRequest(fileKey, token)),
    doFetch(buildComponentSetsRequest(fileKey, token))
  ]);
  if (nameRes.status === null || nameRes.status < 200 || nameRes.status >= 300) {
    const error = classifyFigmaRestError(nameRes.status);
    post(complementaryResult(kind, false, error.message, error.hint));
    return;
  }
  const fileName = parseFileName(nameRes.json) ?? `${label} file`;
  await figma.clientStorage.setAsync(COMPLEMENTARY_STORAGE[kind].source, { fileKey, fileName });
  const catalog: ComplementaryCatalog = {
    fileKey,
    fetchedAt: Date.now(),
    components: parseComponentsCatalog(componentsRes.json),
    componentSets: parseComponentsCatalog(setsRes.json)
  };
  await figma.clientStorage.setAsync(COMPLEMENTARY_STORAGE[kind].catalog, catalog);
  await postSettingsState();
  const published = catalog.components.length + catalog.componentSets.length;
  post(
    complementaryResult(
      kind,
      true,
      `${label} connected - “${fileName}” adds ${published} recognized component${published === 1 ? '' : 's'}.`
    )
  );
}

async function clearComplementarySource(kind: ComplementaryKind): Promise<void> {
  await figma.clientStorage.deleteAsync(COMPLEMENTARY_STORAGE[kind].source);
  await figma.clientStorage.deleteAsync(COMPLEMENTARY_STORAGE[kind].catalog);
  await postSettingsState();
}

/* ---- AGU-39: the Figma PAT lives in Settings; Source takes only the link.
   Falls back to a token stored with a pre-rename dsSource so existing
   users stay connected without re-entering anything. ---- */

const FIGMA_PAT_KEY = 'sentinel.figmaPat';

async function loadFigmaToken(): Promise<string | null> {
  const stored = (await figma.clientStorage.getAsync(FIGMA_PAT_KEY)) as string | undefined;
  if (stored) return stored;
  const dsSource = await loadDsSource();
  return dsSource?.token ?? null;
}

async function saveFigmaToken(token: string): Promise<void> {
  await figma.clientStorage.setAsync(FIGMA_PAT_KEY, token.trim());
  await postSettingsState();
}

async function clearFigmaToken(): Promise<void> {
  await figma.clientStorage.deleteAsync(FIGMA_PAT_KEY);
  await postSettingsState();
}

async function postSettingsState(): Promise<void> {
  const [stored, dsSource, templateSource, iconsSource, figmaToken] = await Promise.all([
    loadSettings(),
    loadDsSource(),
    loadComplementarySource('template'),
    loadComplementarySource('icons'),
    figma.clientStorage.getAsync(FIGMA_PAT_KEY) as Promise<string | undefined>
  ]);
  const effectiveToken = figmaToken ?? dsSource?.token ?? null;
  post({
    type: 'settings:state',
    settings: {
      provider: stored?.provider ?? 'anthropic',
      maskedKey: stored ? maskKey(stored.key) : null,
      maskedFigmaToken: effectiveToken ? maskKey(effectiveToken) : null,
      dsSource: dsSource
        ? {
            fileKey: dsSource.fileKey,
            fileName: dsSource.fileName,
            maskedToken: maskKey(dsSource.token)
          }
        : null,
      templateSource: templateSource
        ? { fileKey: templateSource.fileKey, fileName: templateSource.fileName }
        : null,
      iconsSource: iconsSource
        ? { fileKey: iconsSource.fileKey, fileName: iconsSource.fileName }
        : null
    }
  });
}

/** Verify URL + token against the Figma API; persist only when both work. */
async function testAndSaveDsSource(url: string, providedToken?: string): Promise<void> {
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
  // AGU-39: the UI sends only the link; the PAT is saved in Settings.
  const token = providedToken?.trim() || (await loadFigmaToken());
  if (!token) {
    post({
      type: 'ds-source:test-result',
      ok: false,
      message: 'No Figma personal access token saved yet.',
      hint: 'Open Settings (gear) and save your token first - Figma → Settings → Security → Personal access tokens (file read scope).'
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
        hint: 'Try again - if it persists, re-check the file URL.'
      });
      return;
    }
    await figma.clientStorage.setAsync(DS_SOURCE_KEY, { fileKey, fileName, token: token.trim() });
    await postSettingsState();
    post({ type: 'ds-source:test-result', ok: true, message: `Connected - reading “${fileName}”. Source saved.` });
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
  const [nameRes, stylesRes, componentsRes, setsRes, variablesRes] = await Promise.all([
    doFetch(buildFileNameRequest(source.fileKey, source.token)),
    doFetch(buildStylesRequest(source.fileKey, source.token)),
    doFetch(buildComponentsRequest(source.fileKey, source.token)),
    doFetch(buildComponentSetsRequest(source.fileKey, source.token)),
    // AGU-41: fetched separately - Enterprise-only, so its failure must not
    // sink the whole catalog the way a styles/components failure would.
    doFetch(buildVariablesRequest(source.fileKey, source.token))
  ]);
  for (const response of [nameRes, stylesRes, componentsRes, setsRes]) {
    if (response.status === null || response.status < 200 || response.status >= 300) {
      const error = classifyFigmaRestError(response.status);
      throw new Error(`${error.message} ${error.hint}`);
    }
  }
  const variablesOk =
    variablesRes.status !== null && variablesRes.status >= 200 && variablesRes.status < 300;
  return {
    fileKey: source.fileKey,
    fileName: parseFileName(nameRes.json) ?? source.fileName,
    thumbnailUrl: parseFileThumbnail(nameRes.json),
    fetchedAt: Date.now(),
    styles: parseStylesCatalog(stylesRes.json),
    components: parseComponentsCatalog(componentsRes.json),
    componentSets: parseComponentsCatalog(setsRes.json),
    variables: variablesOk ? parseVariablesCatalog(variablesRes.json) : [],
    variablesNotice: variablesOk ? null : classifyVariablesRestError(variablesRes.status)
  };
}

/** Cap style imports so huge libraries stay responsive (AGU-45/AGU-50). */
const CATALOG_STYLE_IMPORT_CAP = 100;

/** Keep only what the row renderer needs - raw Paint objects carry
    non-serializable extras (gradientTransform etc.) that don't belong in
    the cached catalog. */
function slimPaint(paint: Paint): PaintLike {
  if (paint.type === 'SOLID') return { type: 'SOLID', color: paint.color, opacity: paint.opacity };
  if ('gradientStops' in paint) {
    return {
      type: paint.type,
      gradientStops: paint.gradientStops.map((stop) => ({ color: stop.color, position: stop.position }))
    };
  }
  return { type: paint.type };
}

/**
 * AGU-45/AGU-50: the REST /styles endpoint returns metadata only - import
 * each published TEXT/FILL style through the Plugin API to read its
 * typography or paints (same pattern as AGU-42's variable imports).
 * Best-effort: a failed or capped import just leaves the fields undefined.
 */
async function enrichCatalogStyles(catalog: DsCatalog): Promise<void> {
  let imported = 0;
  for (const style of catalog.styles) {
    if (style.styleType !== 'TEXT' && style.styleType !== 'FILL') continue;
    if (imported >= CATALOG_STYLE_IMPORT_CAP) break;
    imported += 1;
    try {
      const local = await figma.importStyleByKeyAsync(style.key);
      if (local.type === 'TEXT') {
        style.fontSize = local.fontSize;
        style.lineHeight = local.lineHeight;
      } else if (local.type === 'PAINT') {
        style.paints = local.paints.map(slimPaint);
      }
    } catch {
      // Not importable (e.g. library not accessible from this file) - the
      // row degrades to a dash/short key in the UI.
    }
  }
}

/**
 * Read (or reuse) the DS catalog. Failures degrade to the Plugin-API
 * signals with a notice - never a hard ingestion failure (AGU-23 AC).
 */
async function refreshDsCatalog(force = false): Promise<void> {
  const source = await loadDsSource();
  if (!source) return;

  const cached = (await figma.clientStorage.getAsync(DS_CATALOG_KEY)) as DsCatalog | undefined;
  // A user-initiated re-check (AGU-32) must bypass the cache - "re-check"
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
    await enrichCatalogStyles(catalog);
    await figma.clientStorage.setAsync(DS_CATALOG_KEY, catalog);
    post({ type: 'ds-catalog:result', catalog, fromCache: false });
  } catch (error) {
    post({
      type: 'ds-catalog:error',
      message: errorMessage(error, 'Could not read the design system catalog.'),
      hint: 'Showing Plugin-API detection instead - check the DS source in Settings.'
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
    post({ type: 'settings:test-result', ok: true, message: `Connected - ${label} reachable. Key saved.` });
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
        hint: 'Retry - AI output varies between runs.'
      });
      return;
    }
    const parsed = parseHeuristicResponse(text);
    if (!parsed.ok) {
      post({ type: 'heuristic:error', message: parsed.error, hint: 'Retry - AI output varies between runs.' });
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

/**
 * AGU-55: findAllWithCriteria ignores visibility, so hidden layers (or
 * layers inside hidden parents) leaked into attribution and got flagged.
 * A node is effectively hidden when any ancestor up to `root` is hidden.
 */
function isHiddenWithin(node: SceneNode, root: SceneNode): boolean {
  let current: SceneNode | null = node;
  while (current && current.id !== root.id) {
    if (current.visible === false) return true;
    current = current.parent as SceneNode | null;
  }
  return false;
}

async function attributeAgainstCatalog(
  result: ConsistencyResult,
  scannable: ScannableNode,
  frame: SceneNode,
  catalog: DsCatalog,
  extraComponentKeys: readonly string[] = []
): Promise<ConsistencyResult> {
  const styleKeys = new Set(catalog.styles.map((s) => s.key));
  // AGU-54: the template file's published components count as recognized.
  const componentKeys = new Set([
    ...[...catalog.components, ...catalog.componentSets].map((c) => c.key),
    ...extraComponentKeys
  ]);

  // Styles: resolve each unique bound style id once.
  const usages = collectBoundStyleUsages(scannable);
  const uniqueIds = [...new Set(usages.map((u) => u.styleId))].slice(0, ATTRIBUTION_STYLE_CAP);
  const infoById: Record<string, StyleInfo | undefined> = {};
  for (const id of uniqueIds) {
    try {
      const style = await figma.getStyleByIdAsync(id);
      if (style) infoById[id] = { key: style.key, name: style.name, remote: style.remote };
    } catch {
      // Dangling style id - leave unresolved (neither attributed nor flagged).
    }
  }
  const styleResult = attributeStyles(usages, infoById, styleKeys);

  // Components: resolve each instance's main component (variant or set key).
  // AGU-57: only top-most instances are assessed - an instance nested
  // inside another instance is that component's internal anatomy (e.g. a
  // building block inside List Item), not a decision this screen made.
  const instances =
    'findAllWithCriteria' in frame
      ? (frame as FrameNode)
          .findAllWithCriteria({ types: ['INSTANCE'] })
          .filter(
            (instance) => isTopmostInstance(instance, frame) && !isHiddenWithin(instance, frame)
          )
          .slice(0, ATTRIBUTION_INSTANCE_CAP)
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
      // Broken instance - skip.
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
    // Deterministic analyses first - never blocked by the AI path.
    try {
      const scannable = toScannable(frame as unknown as FigmaLikeNode, figma.mixed);
      let result = scanConsistency(scannable);
      const catalog = await loadCachedCatalog();

      // P2 FR-13: key-exact attribution against the REST catalog (best-effort).
      if (catalog) {
        try {
          result = await attributeAgainstCatalog(
            result,
            scannable,
            frame,
            catalog,
            await complementaryComponentKeys()
          );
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

/* ---- AGU-39: Recognized/Disengaged classification of a chosen frame ---- */

const PARTS_CAP = 24;
const PART_THUMBNAIL_CAP = 18;
const PART_THUMBNAIL_WIDTH_PX = 240;

/** Instances that are top-most within `root` (not nested in another instance). */
function isTopmostInstance(instance: InstanceNode, root: SceneNode): boolean {
  let parent = instance.parent;
  while (parent && parent.id !== root.id) {
    if (parent.type === 'INSTANCE') return false;
    parent = parent.parent;
  }
  return true;
}

async function instanceCandidate(
  instance: InstanceNode,
  componentKeys: ReadonlySet<string>
): Promise<PartCandidate | null> {
  try {
    const main = await instance.getMainComponentAsync();
    if (!main) {
      return {
        nodeId: instance.id,
        nodeName: instance.name,
        isInstance: false,
        key: null,
        componentName: null,
        remote: false
      };
    }
    const set = main.parent?.type === 'COMPONENT_SET' ? main.parent : null;
    // Catalog membership may be recorded under the variant key or the set key.
    const key = componentKeys.has(main.key) ? main.key : (set?.key ?? main.key);
    return {
      nodeId: instance.id,
      nodeName: instance.name,
      isInstance: true,
      key: key || null,
      componentName: set ? set.name : main.name,
      remote: main.remote
    };
  } catch {
    return null; // Broken instance - skip.
  }
}

async function runPartsScan(frameId: string): Promise<void> {
  const node = (await figma.getNodeByIdAsync(frameId)) as SceneNode | null;
  if (!node || !('children' in node)) {
    post({ type: 'parts:error', message: 'That frame is no longer on the page - pick another screen.' });
    return;
  }
  post({ type: 'parts:running', frameName: node.name });
  try {
    const catalog = await loadCachedCatalog();
    // AGU-54: the template file's published components count as recognized.
    const templateKeys = await complementaryComponentKeys();
    const componentKeys = new Set([
      ...(catalog ? [...catalog.components, ...catalog.componentSets].map((c) => c.key) : []),
      ...templateKeys
    ]);

    const candidates: PartCandidate[] = [];
    for (const child of (node as FrameNode).children) {
      if (candidates.length >= PARTS_CAP) break;
      if (child.visible === false) continue;
      if (child.type === 'INSTANCE') {
        const candidate = await instanceCandidate(child, componentKeys);
        if (candidate) candidates.push(candidate);
        continue;
      }
      const inner =
        'findAllWithCriteria' in child
          ? (child as FrameNode)
              .findAllWithCriteria({ types: ['INSTANCE'] })
              .filter(
                (instance) => isTopmostInstance(instance, child) && !isHiddenWithin(instance, child)
              )
          : [];
      if (inner.length === 0) {
        // A subtree with no component at all is itself a disengaged part.
        candidates.push({
          nodeId: child.id,
          nodeName: child.name,
          isInstance: false,
          key: null,
          componentName: null,
          remote: false
        });
        continue;
      }
      for (const instance of inner) {
        if (candidates.length >= PARTS_CAP) break;
        const candidate = await instanceCandidate(instance, componentKeys);
        if (candidate) candidates.push(candidate);
      }
    }

    const { recognized, disengaged } = classifyParts(
      candidates,
      componentKeys,
      catalog !== null || templateKeys.length > 0
    );

    let exported = 0;
    const withThumbnails = async (refs: PartRef[]): Promise<PartItem[]> => {
      const items: PartItem[] = [];
      for (const ref of refs) {
        let thumbnail: Uint8Array | null = null;
        if (exported < PART_THUMBNAIL_CAP) {
          try {
            const part = (await figma.getNodeByIdAsync(ref.nodeId)) as SceneNode | null;
            if (part && 'exportAsync' in part) {
              thumbnail = await part.exportAsync({
                format: 'PNG',
                constraint: { type: 'WIDTH', value: PART_THUMBNAIL_WIDTH_PX }
              });
              exported += 1;
            }
          } catch {
            thumbnail = null;
          }
        }
        items.push({ ...ref, thumbnail });
      }
      return items;
    };

    post({
      type: 'parts:result',
      frameId,
      recognized: await withThumbnails(recognized),
      disengaged: await withThumbnails(disengaged)
    });
  } catch (error) {
    post({ type: 'parts:error', message: errorMessage(error, 'Scanning the frame’s layers failed.') });
  }
}

/* ---- AGU-53: issue locate + redline remarks ---- */

/** Select and zoom to an issue's layer; explain when it no longer exists. */
async function locateIssueNode(nodeId: string): Promise<void> {
  const node = (await figma.getNodeByIdAsync(nodeId)) as SceneNode | null;
  if (!node || node.removed) {
    post({ type: 'remarks:result', ok: false, message: 'That layer no longer exists - re-run the evaluation.' });
    return;
  }
  figma.currentPage.selection = [node];
  figma.viewport.scrollAndZoomIntoView([node]);
}

/**
 * AGU-53: annotate each flagged layer via Figma's native annotations (the
 * Annotation/Y tool) - owner-specified format: the flagged layer's own
 * name on the first line (the exact component/frame the comment is about,
 * not the screen it sits in), the consistency guidance below. No canvas
 * drawing (redlines proved too cluttered on dense screens); re-annotating
 * a node replaces its previous annotation.
 */
async function drawRemarks(items: RemarkItem[]): Promise<void> {
  try {
    // A node holds ONE plugin annotation - writing per issue would keep
    // only the last (the owner's Switch showed 1 of its 4 paddings). Group
    // every message for the same layer into a single annotation.
    const messagesByNode = new Map<string, string[]>();
    for (const item of items) {
      const list = messagesByNode.get(item.nodeId) ?? [];
      list.push(item.message);
      messagesByNode.set(item.nodeId, list);
    }

    let annotatedNodes = 0;
    let annotatedIssues = 0;
    let missing = 0;
    for (const [nodeId, messages] of messagesByNode) {
      const node = (await figma.getNodeByIdAsync(nodeId)) as SceneNode | null;
      if (!node || node.removed) {
        missing += 1;
        continue;
      }
      const body = messages.length === 1 ? messages[0] : messages.map((m) => `- ${m}`).join('\n');
      (node as SceneNode & { annotations: { labelMarkdown: string }[] }).annotations = [
        { labelMarkdown: `**${node.name}**\n\n${body}` }
      ];
      annotatedNodes += 1;
      annotatedIssues += messages.length;
    }

    if (annotatedNodes === 0) {
      post({
        type: 'remarks:result',
        ok: false,
        message:
          missing > 0
            ? 'None of those layers exist anymore - re-run the evaluation.'
            : 'Nothing to annotate.'
      });
      return;
    }
    post({
      type: 'remarks:result',
      ok: true,
      message: `${annotatedIssues} issue${annotatedIssues === 1 ? '' : 's'} annotated across ${annotatedNodes} layer${annotatedNodes === 1 ? '' : 's'} - open the Annotation (Y) tool to review.`
    });
  } catch (error) {
    // Most likely: the annotations API isn't available on this file/plan.
    post({
      type: 'remarks:result',
      ok: false,
      message: errorMessage(error, 'Annotating failed - this file may not support annotations.')
    });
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
    case 'template-source:save-and-test':
      void testAndSaveComplementarySource('template', message.url);
      break;
    case 'template-source:clear':
      void clearComplementarySource('template');
      break;
    case 'icons-source:save-and-test':
      void testAndSaveComplementarySource('icons', message.url);
      break;
    case 'icons-source:clear':
      void clearComplementarySource('icons');
      break;
    case 'figma-token:save':
      void saveFigmaToken(message.token);
      break;
    case 'figma-token:clear':
      void clearFigmaToken();
      break;
    case 'parts:scan':
      void runPartsScan(message.frameId);
      break;
    case 'issue:locate':
      void locateIssueNode(message.nodeId);
      break;
    case 'remarks:draw':
      void drawRemarks(message.items);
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

// AGU-35: no auto-ingestion at launch - the flow starts at the welcome
// screen and ingestion runs when the user passes the source step
// ('ingestion:retry', which also bypasses the catalog cache).
reportSelection();
