import type { DsCatalog } from '../core/figmarest';
import type { HeuristicEvaluation } from '../core/heuristics';
import type { ComponentRow, TokenRow } from '../core/inspection';
import type { PartRef } from '../core/parts';
import type { ProviderId } from '../core/providers';
import type { ConsistencyResult, IngestionSummary } from '../core/types';
import type { WcagResult } from '../core/wcag';

/** One entry in the FR-03 screen picker. */
export interface ScreenItem {
  id: string;
  name: string;
  /** PNG bytes for the thumbnail; null when export failed. */
  thumbnail: Uint8Array | null;
}

/** The currently selected evaluable frame on the canvas, if any. */
export interface SelectionInfo {
  frameId: string | null;
  frameName: string | null;
}

/** P2 FR-11: configured design-system source (token never crosses in full). */
export interface DsSourceState {
  fileKey: string;
  /** REST-verified file name, captured at Test time. */
  fileName: string;
  maskedToken: string;
}

/** AGU-39: one classified part of the selected frame, with its thumbnail. */
export interface PartItem extends PartRef {
  /** PNG bytes for the part thumbnail; null when export failed. */
  thumbnail: Uint8Array | null;
}

/** FR-10 settings snapshot - secrets never cross to the UI in full. */
export interface SettingsState {
  provider: ProviderId;
  maskedKey: string | null;
  dsSource: DsSourceState | null;
  /** AGU-54/AGU-56: optional complementary files (template compilation,
      icons library) - their components are recognized, but they are never
      read into Inspect. */
  templateSource: { fileKey: string; fileName: string } | null;
  iconsSource: { fileKey: string; fileName: string } | null;
  /** AGU-39: Figma PAT lives in Settings; Source only takes the file link. */
  maskedFigmaToken: string | null;
}

/** Messages posted from the plugin main thread to the iframe UI. */
export type PluginToUi =
  | { type: 'ingestion:loading' }
  | { type: 'ingestion:result'; summary: IngestionSummary; elapsedMs: number }
  | { type: 'ingestion:error'; message: string }
  /** AGU-21: user-provided library name, persisted in file plugin data. */
  | { type: 'library-label'; label: string | null }
  | { type: 'inspection:loading' }
  | { type: 'inspection:result'; tokens: TokenRow[]; components: ComponentRow[] }
  | { type: 'inspection:error'; message: string }
  | { type: 'screens:loading' }
  | { type: 'screens:result'; screens: ScreenItem[] }
  | { type: 'screens:error'; message: string }
  | { type: 'selection'; selection: SelectionInfo }
  | { type: 'scan:running'; frameName: string }
  | { type: 'scan:result'; frameName: string; result: ConsistencyResult }
  | { type: 'scan:error'; message: string }
  | { type: 'wcag:result'; result: WcagResult }
  | { type: 'settings:state'; settings: SettingsState }
  | { type: 'settings:testing' }
  | { type: 'settings:test-result'; ok: boolean; message: string; hint?: string }
  | { type: 'ds-source:testing' }
  | { type: 'ds-source:test-result'; ok: boolean; message: string; hint?: string }
  | { type: 'template-source:testing' }
  | { type: 'template-source:test-result'; ok: boolean; message: string; hint?: string }
  | { type: 'icons-source:testing' }
  | { type: 'icons-source:test-result'; ok: boolean; message: string; hint?: string }
  /** P2 FR-12: the REST-read design system catalog (null = source cleared). */
  | { type: 'ds-catalog:result'; catalog: DsCatalog | null; fromCache: boolean }
  | { type: 'ds-catalog:error'; message: string; hint: string }
  | { type: 'heuristic:skipped'; reason: 'not-configured' | 'declined' }
  | { type: 'heuristic:consent-needed'; providerLabel: string }
  | { type: 'heuristic:running' }
  | { type: 'heuristic:result'; evaluation: HeuristicEvaluation }
  | { type: 'heuristic:error'; message: string; hint: string }
  /** AGU-39: Recognized/Disengaged classification of the selected frame. */
  | { type: 'parts:running'; frameName: string }
  | { type: 'parts:result'; frameId: string; recognized: PartItem[]; disengaged: PartItem[] }
  | { type: 'parts:error'; message: string }
  /** AGU-53: outcome of drawing redline remarks (or locating a layer). */
  | { type: 'remarks:result'; ok: boolean; message: string };

/** Messages posted from the iframe UI to the plugin main thread. */
export type UiToPlugin =
  | { type: 'ingestion:retry' }
  | { type: 'library-label:set'; label: string }
  | { type: 'inspection:load' }
  | { type: 'screens:list' }
  | { type: 'screens:select'; id: string }
  | { type: 'scan:run' }
  | { type: 'settings:get' }
  | { type: 'settings:save-and-test'; provider: ProviderId; key: string }
  | { type: 'settings:clear' }
  /** AGU-39: token omitted → main thread uses the PAT saved in Settings. */
  | { type: 'ds-source:save-and-test'; url: string; token?: string }
  | { type: 'ds-source:clear' }
  /** AGU-54/AGU-56: complementary files (components recognized, not inspected). */
  | { type: 'template-source:save-and-test'; url: string }
  | { type: 'template-source:clear' }
  | { type: 'icons-source:save-and-test'; url: string }
  | { type: 'icons-source:clear' }
  | { type: 'figma-token:save'; token: string }
  | { type: 'figma-token:clear' }
  | { type: 'heuristic:consent'; granted: boolean }
  | { type: 'heuristic:retry' }
  | { type: 'parts:scan'; frameId: string }
  /** AGU-53: select + zoom to an issue's layer on the canvas. */
  | { type: 'issue:locate'; nodeId: string }
  /** AGU-53: draw redline remarks (label + arrow + annotation) per issue. */
  | { type: 'remarks:draw'; items: RemarkItem[] };

/** AGU-53: one redline remark - the flagged layer and its guidance note. */
export interface RemarkItem {
  nodeId: string;
  message: string;
}
