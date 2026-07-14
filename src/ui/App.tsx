import { useEffect, useState } from 'react';
import type { ConsistencyResult, IngestionSummary } from '../core/types';
import type { PluginToUi, UiToPlugin } from '../shared/messages';

const ENABLE_LIBRARY_HELP_URL =
  'https://help.figma.com/hc/en-us/articles/360038743434-Enable-libraries-in-team-files';

const send = (message: UiToPlugin) => parent.postMessage({ pluginMessage: message }, '*');

type IngestionState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'done'; summary: IngestionSummary; elapsedMs: number };

type ScanState =
  | { phase: 'idle' }
  | { phase: 'running'; frameName: string }
  | { phase: 'error'; message: string }
  | { phase: 'done'; frameName: string; result: ConsistencyResult };

export function App() {
  const [ingestion, setIngestion] = useState<IngestionState>({ phase: 'loading' });
  const [scan, setScan] = useState<ScanState>({ phase: 'idle' });
  const [selection, setSelection] = useState<string | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent<{ pluginMessage?: PluginToUi }>) => {
      const message = event.data.pluginMessage;
      if (!message) return;
      switch (message.type) {
        case 'ingestion:loading':
          setIngestion({ phase: 'loading' });
          break;
        case 'ingestion:result':
          setIngestion({ phase: 'done', summary: message.summary, elapsedMs: message.elapsedMs });
          break;
        case 'ingestion:error':
          setIngestion({ phase: 'error', message: message.message });
          break;
        case 'selection':
          setSelection(message.frameName);
          break;
        case 'scan:running':
          setScan({ phase: 'running', frameName: message.frameName });
          break;
        case 'scan:result':
          setScan({ phase: 'done', frameName: message.frameName, result: message.result });
          break;
        case 'scan:error':
          setScan({ phase: 'error', message: message.message });
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            S
          </span>
          Sentinel
        </div>
      </header>
      <main className="body">
        <Screen ingestion={ingestion} scan={scan} selection={selection} setScan={setScan} />
      </main>
    </div>
  );
}

function Screen(props: {
  ingestion: IngestionState;
  scan: ScanState;
  selection: string | null;
  setScan: (state: ScanState) => void;
}) {
  const { ingestion, scan, selection, setScan } = props;

  if (ingestion.phase === 'loading') {
    return (
      <div className="center" role="status" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <p className="h">Reading design system…</p>
        <p className="muted">Library variables, styles, and components.</p>
      </div>
    );
  }

  if (ingestion.phase === 'error') {
    return (
      <div className="center" role="alert">
        <p className="h">Couldn’t read the design system</p>
        <p className="muted">{ingestion.message}</p>
        <button className="btn btn-primary mt16" onClick={() => send({ type: 'ingestion:retry' })}>
          Try again
        </button>
      </div>
    );
  }

  if (ingestion.summary.status === 'no-library') {
    return <NoLibrary counts={ingestion.summary.counts} />;
  }

  if (scan.phase === 'running') {
    return (
      <div role="status" aria-live="polite">
        <p className="eyebrow">Evaluating “{scan.frameName}”</p>
        <p className="h">Running consistency check…</p>
        <div className="card mt12">
          <div className="prog">
            <span className="ico ico-run" aria-hidden="true">
              ▶
            </span>
            <div>
              <b>Consistency</b>
              <div className="muted">Checking bound tokens and styles</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (scan.phase === 'done') {
    return <Report frameName={scan.frameName} result={scan.result} onBack={() => setScan({ phase: 'idle' })} />;
  }

  return (
    <DesignSystem
      summary={ingestion.summary}
      elapsedMs={ingestion.elapsedMs}
      selection={selection}
      scanError={scan.phase === 'error' ? scan.message : null}
    />
  );
}

function NoLibrary(props: { counts: IngestionSummary['counts'] }) {
  const localAssets =
    props.counts.localPaintStyles +
    props.counts.localTextStyles +
    props.counts.localEffectStyles +
    props.counts.localComponents;

  return (
    <div className="center">
      <p className="eyebrow">Step 1 of 4</p>
      <p className="h">No design-system library enabled</p>
      <p className="muted">
        Sentinel checks your screen against an enabled library. Figma plugins can’t enable a
        library for you, so turn one on first, then come back.
        {localAssets > 0 && ` (Found ${localAssets} local styles/components — a library is still needed.)`}
      </p>
      <a className="btn btn-primary mt16" href={ENABLE_LIBRARY_HELP_URL} target="_blank" rel="noreferrer">
        How to enable a library
      </a>
      <button className="btn btn-ghost mt8" onClick={() => send({ type: 'ingestion:retry' })}>
        I enabled one — re-check
      </button>
    </div>
  );
}

function DesignSystem(props: {
  summary: IngestionSummary;
  elapsedMs: number;
  selection: string | null;
  scanError: string | null;
}) {
  const { counts } = props.summary;
  return (
    <div>
      <p className="eyebrow">Step 1 of 4</p>
      <p className="h">Design system detected</p>
      <p className="muted">Read from your enabled library in {(props.elapsedMs / 1000).toFixed(1)}s.</p>

      <dl className="card mt12">
        <CountRow label="Library variable collections" value={counts.libraryCollections} />
        <CountRow label="Color styles" value={counts.localPaintStyles} />
        <CountRow label="Text styles" value={counts.localTextStyles} />
        <CountRow label="Effect styles" value={counts.localEffectStyles} />
        <CountRow label="Components (this page)" value={counts.localComponents} />
      </dl>

      <button
        className="btn btn-primary mt16"
        disabled={!props.selection}
        onClick={() => send({ type: 'scan:run' })}
      >
        {props.selection ? `Scan “${props.selection}”` : 'Scan selection'}
      </button>
      <p className="muted mt8 center-text" aria-live="polite">
        {props.selection ? 'Runs the consistency check on the selected frame.' : 'Select a frame to evaluate.'}
      </p>
      {props.scanError && (
        <p className="alert alert-bad mt8" role="alert">
          {props.scanError}
        </p>
      )}
    </div>
  );
}

function CountRow(props: { label: string; value: number }) {
  return (
    <div className="row">
      <dt className="muted">{props.label}</dt>
      <dd>
        <b>{props.value}</b>
      </dd>
    </div>
  );
}

function scoreBand(score: number): 'ok' | 'warn' | 'bad' {
  if (score >= 85) return 'ok';
  if (score >= 60) return 'warn';
  return 'bad';
}

const BAND_LABEL = { ok: 'On system', warn: 'Needs work', bad: 'Off system' } as const;

function Report(props: { frameName: string; result: ConsistencyResult; onBack: () => void }) {
  const { result } = props;
  const band = scoreBand(result.score);

  return (
    <div>
      <div className="row">
        <p className="h">{props.frameName}</p>
        <span className={`chip chip-${band}`}>{BAND_LABEL[band]}</span>
      </div>

      <div className="tile mt12" role="status">
        <div className={`n ${band}`}>{result.score}%</div>
        <div className="l">Consistency</div>
        <p className="muted mt8">
          {result.boundDecisions} of {result.totalDecisions} design decisions bound ·{' '}
          {result.nodesScanned} layers scanned
        </p>
      </div>

      {result.violations.length === 0 ? (
        <p className="alert alert-ok mt12">✓ Every design decision is bound to a token or style.</p>
      ) : (
        <>
          <p className="eyebrow mt16">Off-system layers · {result.violations.length}</p>
          <ul className="issues">
            {result.violations.map((violation, index) => (
              <li className="issue" key={`${violation.nodeId}-${violation.property}-${index}`}>
                <div className="t">
                  {violation.nodeName}
                  <span className="chip chip-bad">{violation.property}</span>
                </div>
                {violation.detail && <div className="d">{violation.detail}</div>}
              </li>
            ))}
          </ul>
        </>
      )}

      <button className="btn btn-secondary mt16" onClick={props.onBack}>
        ← Scan another frame
      </button>
    </div>
  );
}
