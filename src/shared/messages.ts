import type { ComponentRow, TokenRow } from '../core/inspection';
import type { ConsistencyResult, IngestionSummary } from '../core/types';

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

/** Messages posted from the plugin main thread to the iframe UI. */
export type PluginToUi =
  | { type: 'ingestion:loading' }
  | { type: 'ingestion:result'; summary: IngestionSummary; elapsedMs: number }
  | { type: 'ingestion:error'; message: string }
  | { type: 'inspection:loading' }
  | { type: 'inspection:result'; tokens: TokenRow[]; components: ComponentRow[] }
  | { type: 'inspection:error'; message: string }
  | { type: 'screens:loading' }
  | { type: 'screens:result'; screens: ScreenItem[] }
  | { type: 'screens:error'; message: string }
  | { type: 'selection'; selection: SelectionInfo }
  | { type: 'scan:running'; frameName: string }
  | { type: 'scan:result'; frameName: string; result: ConsistencyResult }
  | { type: 'scan:error'; message: string };

/** Messages posted from the iframe UI to the plugin main thread. */
export type UiToPlugin =
  | { type: 'ingestion:retry' }
  | { type: 'inspection:load' }
  | { type: 'screens:list' }
  | { type: 'screens:select'; id: string }
  | { type: 'scan:run' };
