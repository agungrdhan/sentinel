/// <reference types="@figma/plugin-typings" />
import { toScannable, type FigmaLikeNode } from './core/adapter';
import { scanConsistency } from './core/consistency';
import { summarizeIngestion } from './core/ingestion';
import type { PluginToUi, UiToPlugin } from './shared/messages';

figma.showUI(__html__, { width: 380, height: 600 });

const post = (message: PluginToUi) => figma.ui.postMessage(message);

/** FR-01 NFR: counts must be reported within 5 seconds. */
const INGESTION_BUDGET_MS = 5000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Reading the design system took longer than 5 seconds.')),
      ms
    );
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
        // Current page only: file-wide component discovery needs every page
        // loaded (dynamic-page), which can blow the 5s ingestion budget.
        const components = figma.currentPage.findAllWithCriteria({
          types: ['COMPONENT', 'COMPONENT_SET']
        });
        return summarizeIngestion({
          libraryCollections: collections.map((c) => ({ name: c.name })),
          localPaintStyles: paintStyles.map((s) => ({ name: s.name })),
          localTextStyles: textStyles.map((s) => ({ name: s.name })),
          localEffectStyles: effectStyles.map((s) => ({ name: s.name })),
          localComponents: components.map((c) => ({ name: c.name }))
        });
      })(),
      INGESTION_BUDGET_MS
    );
    post({ type: 'ingestion:result', summary, elapsedMs: Date.now() - startedAt });
  } catch (error) {
    post({
      type: 'ingestion:error',
      message: error instanceof Error ? error.message : 'Could not read the design system.'
    });
  }
}

const SCANNABLE_ROOTS: ReadonlyArray<string> = ['FRAME', 'COMPONENT', 'COMPONENT_SET', 'SECTION'];

function selectedFrame(): SceneNode | null {
  const [first] = figma.currentPage.selection;
  return first && SCANNABLE_ROOTS.includes(first.type) ? first : null;
}

function reportSelection(): void {
  const frame = selectedFrame();
  post({ type: 'selection', frameName: frame ? frame.name : null });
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
    post({
      type: 'scan:error',
      message: error instanceof Error ? error.message : 'The scan failed unexpectedly.'
    });
  }
}

figma.ui.onmessage = (message: UiToPlugin) => {
  switch (message.type) {
    case 'ingestion:retry':
      void runIngestion();
      break;
    case 'scan:run':
      runScan();
      break;
  }
};

figma.on('selectionchange', reportSelection);

void runIngestion().then(reportSelection);
