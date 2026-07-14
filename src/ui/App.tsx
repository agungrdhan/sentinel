import { useEffect, useMemo, useState } from 'react';
import type { ComponentRow, TokenRow } from '../core/inspection';
import type { ConsistencyResult, IngestionSummary } from '../core/types';
import type { PluginToUi, ScreenItem, SelectionInfo, UiToPlugin } from '../shared/messages';

const ENABLE_LIBRARY_HELP_URL =
  'https://help.figma.com/hc/en-us/articles/360038743434-Enable-libraries-in-team-files';

const send = (message: UiToPlugin) => parent.postMessage({ pluginMessage: message }, '*');

type Step = 'ds' | 'inspect' | 'select';

type IngestionState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'done'; summary: IngestionSummary; elapsedMs: number };

type InspectionState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'done'; tokens: TokenRow[]; components: ComponentRow[] };

type ScreensState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'done'; screens: ScreenItem[] };

type ScanState =
  | { phase: 'idle' }
  | { phase: 'blocked'; message: string }
  | { phase: 'running'; frameName: string }
  | { phase: 'error'; message: string }
  | { phase: 'done'; frameName: string; result: ConsistencyResult };

const STEP_INDEX: Record<Step, number> = { ds: 1, inspect: 2, select: 3 };

export function App() {
  const [step, setStep] = useState<Step>('ds');
  const [ingestion, setIngestion] = useState<IngestionState>({ phase: 'loading' });
  const [inspection, setInspection] = useState<InspectionState>({ phase: 'idle' });
  const [screens, setScreens] = useState<ScreensState>({ phase: 'idle' });
  const [scan, setScan] = useState<ScanState>({ phase: 'idle' });
  const [selection, setSelection] = useState<SelectionInfo>({ frameId: null, frameName: null });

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
        case 'inspection:loading':
          setInspection({ phase: 'loading' });
          break;
        case 'inspection:result':
          setInspection({ phase: 'done', tokens: message.tokens, components: message.components });
          break;
        case 'inspection:error':
          setInspection({ phase: 'error', message: message.message });
          break;
        case 'screens:loading':
          setScreens({ phase: 'loading' });
          break;
        case 'screens:result':
          setScreens({ phase: 'done', screens: message.screens });
          break;
        case 'screens:error':
          setScreens({ phase: 'error', message: message.message });
          break;
        case 'selection':
          setSelection(message.selection);
          break;
        case 'scan:running':
          setScan({ phase: 'running', frameName: message.frameName });
          break;
        case 'scan:result':
          setScan({ phase: 'done', frameName: message.frameName, result: message.result });
          break;
        case 'scan:error':
          setScan({ phase: 'blocked', message: message.message });
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const activeStep = scan.phase === 'running' || scan.phase === 'done' ? 4 : STEP_INDEX[step];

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
      <nav className="steps" aria-label={`Step ${activeStep} of 4`}>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={n <= activeStep ? 'dot on' : 'dot'} />
        ))}
      </nav>
      <main className="body">
        <Router
          step={step}
          setStep={setStep}
          ingestion={ingestion}
          inspection={inspection}
          screens={screens}
          scan={scan}
          setScan={setScan}
          selection={selection}
        />
      </main>
    </div>
  );
}

function Router(props: {
  step: Step;
  setStep: (step: Step) => void;
  ingestion: IngestionState;
  inspection: InspectionState;
  screens: ScreensState;
  scan: ScanState;
  setScan: (state: ScanState) => void;
  selection: SelectionInfo;
}) {
  const { step, setStep, ingestion, inspection, screens, scan, setScan, selection } = props;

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
    return (
      <Report
        frameName={scan.frameName}
        result={scan.result}
        onBack={() => {
          setScan({ phase: 'idle' });
          setStep('select');
          send({ type: 'screens:list' });
        }}
      />
    );
  }

  if (step === 'inspect') {
    return (
      <Inspection
        state={inspection}
        onContinue={() => {
          setStep('select');
          send({ type: 'screens:list' });
        }}
      />
    );
  }

  if (step === 'select') {
    return <ScreenPicker state={screens} selection={selection} scan={scan} setScan={setScan} />;
  }

  return (
    <DesignSystem
      summary={ingestion.summary}
      elapsedMs={ingestion.elapsedMs}
      onContinue={() => {
        setStep('inspect');
        send({ type: 'inspection:load' });
      }}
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
  onContinue: () => void;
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

      <button className="btn btn-primary mt16" onClick={props.onContinue}>
        Continue →
      </button>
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

function Inspection(props: { state: InspectionState; onContinue: () => void }) {
  const [tab, setTab] = useState<'tokens' | 'components'>('tokens');
  const { state } = props;

  if (state.phase === 'loading' || state.phase === 'idle') {
    return (
      <div className="center" role="status" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <p className="h">Reading token details…</p>
        <p className="muted">Variable values and component variants.</p>
      </div>
    );
  }

  if (state.phase === 'error') {
    return (
      <div className="center" role="alert">
        <p className="h">Couldn’t read token details</p>
        <p className="muted">{state.message}</p>
        <button className="btn btn-primary mt16" onClick={() => send({ type: 'inspection:load' })}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className="eyebrow">Step 2 of 4</p>
      <p className="h">Verify the read</p>
      <div className="tabs mt12" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'tokens'}
          className={tab === 'tokens' ? 'tab on' : 'tab'}
          onClick={() => setTab('tokens')}
        >
          Tokens · {state.tokens.length}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'components'}
          className={tab === 'components' ? 'tab on' : 'tab'}
          onClick={() => setTab('components')}
        >
          Components · {state.components.length}
        </button>
      </div>

      {tab === 'tokens' ? (
        state.tokens.length === 0 ? (
          <p className="alert alert-bad">No tokens found in the enabled library or local styles.</p>
        ) : (
          <ul className="card list scroll" aria-label="Design tokens">
            {state.tokens.map((token, index) => (
              <li className="tok" key={`${token.name}-${index}`}>
                <span
                  className={token.color ? 'swatch' : 'swatch swatch-empty'}
                  style={token.color ? { background: token.color } : undefined}
                  aria-hidden="true"
                />
                <span className="tok-name">
                  {token.name}
                  <span className="tok-type">{token.type}</span>
                </span>
                <span className="tok-val">{token.value}</span>
              </li>
            ))}
          </ul>
        )
      ) : state.components.length === 0 ? (
        <p className="alert alert-bad">No components found on this page.</p>
      ) : (
        <ul className="card list scroll" aria-label="Components">
          {state.components.map((component) => (
            <li className="tok" key={component.key}>
              <span className="tok-name">
                {component.name}
                <span className="tok-type">{component.variants ?? 'No variants'}</span>
              </span>
              <span className="tok-val">{component.key.slice(0, 8)}</span>
            </li>
          ))}
        </ul>
      )}

      <button className="btn btn-primary mt16" onClick={props.onContinue}>
        Continue →
      </button>
    </div>
  );
}

function ScreenPicker(props: {
  state: ScreensState;
  selection: SelectionInfo;
  scan: ScanState;
  setScan: (state: ScanState) => void;
}) {
  const { state, selection, scan } = props;

  if (state.phase === 'loading' || state.phase === 'idle') {
    return (
      <div className="center" role="status" aria-live="polite">
        <div className="spinner" aria-hidden="true" />
        <p className="h">Listing frames…</p>
      </div>
    );
  }

  if (state.phase === 'error') {
    return (
      <div className="center" role="alert">
        <p className="h">Couldn’t list frames</p>
        <p className="muted">{state.message}</p>
        <button className="btn btn-primary mt16" onClick={() => send({ type: 'screens:list' })}>
          Try again
        </button>
      </div>
    );
  }

  if (state.screens.length === 0) {
    return (
      <div className="center">
        <p className="eyebrow">Step 3 of 4</p>
        <p className="h">No frames on this page</p>
        <p className="muted">Add a top-level frame (or section) to this page, then refresh.</p>
        <button className="btn btn-primary mt16" onClick={() => send({ type: 'screens:list' })}>
          Refresh
        </button>
      </div>
    );
  }

  return (
    <div>
      <p className="eyebrow">Step 3 of 4</p>
      <p className="h">Choose a screen</p>
      <p className="muted">Select a frame to evaluate — picking one here selects it on the canvas too.</p>

      <div className="grid2 mt12" role="listbox" aria-label="Frames on this page">
        {state.screens.map((screen) => (
          <Thumb
            key={screen.id}
            screen={screen}
            selected={selection.frameId === screen.id}
            onSelect={() => send({ type: 'screens:select', id: screen.id })}
          />
        ))}
      </div>

      <button
        className="btn btn-primary mt16"
        onClick={() => {
          if (!selection.frameId) {
            props.setScan({ phase: 'blocked', message: 'Select a frame to evaluate.' });
            return;
          }
          send({ type: 'scan:run' });
        }}
      >
        {selection.frameName ? `Evaluate “${selection.frameName}”` : 'Evaluate'}
      </button>
      {scan.phase === 'blocked' && (
        <p className="alert alert-bad mt8" role="alert">
          {scan.message}
        </p>
      )}
    </div>
  );
}

function Thumb(props: { screen: ScreenItem; selected: boolean; onSelect: () => void }) {
  const { screen, selected } = props;

  const url = useMemo(
    () =>
      screen.thumbnail
        ? URL.createObjectURL(new Blob([new Uint8Array(screen.thumbnail)], { type: 'image/png' }))
        : null,
    [screen.thumbnail]
  );
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  return (
    <button
      role="option"
      aria-selected={selected}
      className={selected ? 'thumb-btn sel' : 'thumb-btn'}
      onClick={props.onSelect}
    >
      {url ? (
        <img className="thumb-img" src={url} alt="" />
      ) : (
        <span className="thumb-img thumb-fallback" aria-hidden="true" />
      )}
      <span className={selected ? 'selname' : 'selname muted'}>
        {screen.name}
        {selected && ' ✓'}
      </span>
    </button>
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
