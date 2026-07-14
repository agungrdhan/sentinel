/// <reference types="@figma/plugin-typings" />
import { toScannable, type FigmaLikeNode } from './core/adapter';
import { scanConsistency } from './core/consistency';
import { summarizeIngestion } from './core/ingestion';
import {
  buildComponentRow,
  effectStyleRow,
  formatVariableValue,
  paintStyleRow,
  textStyleRow,
  type ComponentRow,
  type TokenRow
} from './core/inspection';
import { isEvaluationTarget, listScreens } from './core/selection';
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

async function runIngestion(): Promise<void> {
  post({ type: 'ingestion:loading' });
  const startedAt = Date.now();
  try {
    const summary = await withTimeout(
      (async () => {
        const [collections, paintStyles, textStyles, effectStyles] = await Promise.all([
          figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync(),
          figma.getLocalPaintStylesAsync(),
          figma.getLocalTextStylesAsync(),
          figma.getLocalEffectStylesAsync()
        ]);
        return summarizeIngestion({
          libraryCollections: collections.map((c) => ({ name: c.name })),
          localPaintStyles: paintStyles.map((s) => ({ name: s.name })),
          localTextStyles: textStyles.map((s) => ({ name: s.name })),
          localEffectStyles: effectStyles.map((s) => ({ name: s.name })),
          localComponents: localComponents().map((c) => ({ name: c.name }))
        });
      })(),
      INGESTION_BUDGET_MS,
      'Reading the design system'
    );
    post({ type: 'ingestion:result', summary, elapsedMs: Date.now() - startedAt });
  } catch (error) {
    post({ type: 'ingestion:error', message: errorMessage(error, 'Could not read the design system.') });
  }
}

/** FR-02: library variable tokens with default-mode values (capped). */
async function libraryTokenRows(): Promise<TokenRow[]> {
  const rows: TokenRow[] = [];
  const defaultModeByCollection = new Map<string, string>();
  let imported = 0;

  const collections = await figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
  for (const collection of collections) {
    const variables = await figma.teamLibrary.getVariablesInLibraryCollectionAsync(collection.key);
    for (const variable of variables) {
      if (imported >= VARIABLE_VALUE_CAP) {
        rows.push({ name: variable.name, type: variable.resolvedType, value: '—' });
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
        const formatted = formatVariableValue(variable.resolvedType, local.valuesByMode[modeId]);
        rows.push({ name: variable.name, type: variable.resolvedType, ...formatted });
      } catch {
        rows.push({ name: variable.name, type: variable.resolvedType, value: '—' });
      }
    }
  }
  return rows;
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

function runScan(): void {
  const frame = selectedFrame();
  if (!frame) {
    post({ type: 'scan:error', message: 'Select a frame to evaluate.' });
    return;
  }
  post({ type: 'scan:running', frameName: frame.name });
  try {
    const result = scanConsistency(toScannable(frame as unknown as FigmaLikeNode, figma.mixed));
    post({ type: 'scan:result', frameName: frame.name, result });
  } catch (error) {
    post({ type: 'scan:error', message: errorMessage(error, 'The scan failed unexpectedly.') });
  }
}

figma.ui.onmessage = (message: UiToPlugin) => {
  switch (message.type) {
    case 'ingestion:retry':
      void runIngestion();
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
      runScan();
      break;
  }
};

figma.on('selectionchange', reportSelection);

void runIngestion().then(reportSelection);
