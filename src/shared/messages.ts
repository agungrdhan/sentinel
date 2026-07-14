import type { ConsistencyResult, IngestionSummary } from '../core/types';

/** Messages posted from the plugin main thread to the iframe UI. */
export type PluginToUi =
  | { type: 'ingestion:loading' }
  | { type: 'ingestion:result'; summary: IngestionSummary; elapsedMs: number }
  | { type: 'ingestion:error'; message: string }
  | { type: 'selection'; frameName: string | null }
  | { type: 'scan:running'; frameName: string }
  | { type: 'scan:result'; frameName: string; result: ConsistencyResult }
  | { type: 'scan:error'; message: string };

/** Messages posted from the iframe UI to the plugin main thread. */
export type UiToPlugin = { type: 'ingestion:retry' } | { type: 'scan:run' };
