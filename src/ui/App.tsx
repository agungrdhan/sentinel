import { useEffect, useMemo, useState } from 'react';
import type { DsCatalog } from '../core/figmarest';
import {
  ArrowLeftIcon,
  EyeIcon,
  EyeOffIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  SettingsIcon
} from './icons';
import type { HeuristicEvaluation } from '../core/heuristics';
import type { ComponentRow, TokenRow } from '../core/inspection';
import { PROVIDERS, type ProviderId } from '../core/providers';
import type { ConsistencyResult, IngestionSummary } from '../core/types';
import type { WcagResult } from '../core/wcag';
import type {
  PluginToUi,
  ScreenItem,
  SelectionInfo,
  SettingsState,
  UiToPlugin
} from '../shared/messages';

const ENABLE_LIBRARY_HELP_URL =
  'https://help.figma.com/hc/en-us/articles/360038743434-Enable-libraries-in-team-files';

const send = (message: UiToPlugin) => parent.postMessage({ pluginMessage: message }, '*');

type Step = 'welcome' | 'source' | 'ds' | 'inspect' | 'select';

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

type WcagState = { phase: 'pending' } | { phase: 'done'; result: WcagResult };

type HeuristicState =
  | { phase: 'idle' }
  | { phase: 'skipped'; reason: 'not-configured' | 'declined' }
  | { phase: 'consent'; providerLabel: string }
  | { phase: 'running' }
  | { phase: 'error'; message: string; hint: string }
  | { phase: 'done'; evaluation: HeuristicEvaluation };

type TestState =
  | { phase: 'idle' }
  | { phase: 'testing' }
  | { phase: 'done'; ok: boolean; message: string; hint?: string };

const STEP_INDEX: Record<Step, number> = { welcome: 0, source: 1, ds: 2, inspect: 3, select: 4 };
const TOTAL_STEPS = 5;

/** AGU-36: where "← Back" leads from each step (H3 — user control). */
const PREVIOUS_STEP: Partial<Record<Step, Step>> = {
  source: 'welcome',
  ds: 'source',
  inspect: 'ds',
  select: 'inspect'
};

export function App() {
  // AGU-35: every open starts fresh at the welcome screen (saved
  // credentials persist in clientStorage; only the flow resets).
  const [step, setStep] = useState<Step>('welcome');
  const [showSettings, setShowSettings] = useState(false);
  const [ingestion, setIngestion] = useState<IngestionState>({ phase: 'loading' });
  // AGU-16: how many ingestion runs have completed — a repeat means the
  // user asked for a re-check and deserves explicit "we checked" feedback.
  const [ingestionRuns, setIngestionRuns] = useState(0);
  const [inspection, setInspection] = useState<InspectionState>({ phase: 'idle' });
  const [screens, setScreens] = useState<ScreensState>({ phase: 'idle' });
  const [scan, setScan] = useState<ScanState>({ phase: 'idle' });
  const [wcag, setWcag] = useState<WcagState>({ phase: 'pending' });
  const [heuristic, setHeuristic] = useState<HeuristicState>({ phase: 'idle' });
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [libraryLabel, setLibraryLabel] = useState<string | null>(null);
  const [test, setTest] = useState<TestState>({ phase: 'idle' });
  const [dsTest, setDsTest] = useState<TestState>({ phase: 'idle' });
  const [dsCatalog, setDsCatalog] = useState<DsCatalog | null>(null);
  const [dsCatalogError, setDsCatalogError] = useState<{ message: string; hint: string } | null>(null);
  const [selection, setSelection] = useState<SelectionInfo>({ frameId: null, frameName: null });

  useEffect(() => {
    send({ type: 'settings:get' });
    const onMessage = (event: MessageEvent<{ pluginMessage?: PluginToUi }>) => {
      const message = event.data.pluginMessage;
      if (!message) return;
      switch (message.type) {
        case 'ingestion:loading':
          setIngestion({ phase: 'loading' });
          break;
        case 'ingestion:result':
          setIngestion({ phase: 'done', summary: message.summary, elapsedMs: message.elapsedMs });
          setIngestionRuns((runs) => runs + 1);
          break;
        case 'ingestion:error':
          setIngestion({ phase: 'error', message: message.message });
          break;
        case 'library-label':
          setLibraryLabel(message.label);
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
          setWcag({ phase: 'pending' });
          setHeuristic({ phase: 'idle' });
          break;
        case 'scan:result':
          setScan({ phase: 'done', frameName: message.frameName, result: message.result });
          break;
        case 'scan:error':
          setScan({ phase: 'blocked', message: message.message });
          break;
        case 'wcag:result':
          setWcag({ phase: 'done', result: message.result });
          break;
        case 'settings:state':
          setSettings(message.settings);
          break;
        case 'settings:testing':
          setTest({ phase: 'testing' });
          break;
        case 'settings:test-result':
          setTest({ phase: 'done', ok: message.ok, message: message.message, hint: message.hint });
          break;
        case 'ds-source:testing':
          setDsTest({ phase: 'testing' });
          break;
        case 'ds-source:test-result':
          setDsTest({ phase: 'done', ok: message.ok, message: message.message, hint: message.hint });
          break;
        case 'ds-catalog:result':
          setDsCatalog(message.catalog);
          setDsCatalogError(null);
          break;
        case 'ds-catalog:error':
          setDsCatalogError({ message: message.message, hint: message.hint });
          break;
        case 'heuristic:skipped':
          setHeuristic({ phase: 'skipped', reason: message.reason });
          break;
        case 'heuristic:consent-needed':
          setHeuristic({ phase: 'consent', providerLabel: message.providerLabel });
          break;
        case 'heuristic:running':
          setHeuristic({ phase: 'running' });
          break;
        case 'heuristic:result':
          setHeuristic({ phase: 'done', evaluation: message.evaluation });
          break;
        case 'heuristic:error':
          setHeuristic({ phase: 'error', message: message.message, hint: message.hint });
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const activeStep = scan.phase === 'running' || scan.phase === 'done' ? TOTAL_STEPS : STEP_INDEX[step];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            S
          </span>
          Sentinel
        </div>
        <button
          className={showSettings ? 'gear on' : 'gear'}
          aria-label={showSettings ? 'Close settings' : 'Settings'}
          aria-pressed={showSettings}
          onClick={() => setShowSettings((open) => !open)}
        >
          <SettingsIcon size={18} />
        </button>
      </header>
      {!showSettings && step !== 'welcome' && (
        <nav className="steps" aria-label={`Step ${activeStep} of ${TOTAL_STEPS}`}>
          {Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map((n) => (
            <span key={n} className={n <= activeStep ? 'dot on' : 'dot'} />
          ))}
        </nav>
      )}
      <main className="body">
        {!showSettings &&
          PREVIOUS_STEP[step] !== undefined &&
          scan.phase !== 'running' &&
          scan.phase !== 'done' && (
            <div className="backbar">
              <button className="linklike back" onClick={() => setStep(PREVIOUS_STEP[step]!)}>
                <ArrowLeftIcon size={14} />
                Back
              </button>
            </div>
          )}
        {showSettings ? (
          <Settings
            settings={settings}
            test={test}
            onBack={() => {
              setTest({ phase: 'idle' });
              setShowSettings(false);
            }}
          />
        ) : (
          <Router
            step={step}
            setStep={setStep}
            ingestion={ingestion}
            inspection={inspection}
            screens={screens}
            scan={scan}
            setScan={setScan}
            wcag={wcag}
            heuristic={heuristic}
            selection={selection}
            rechecked={ingestionRuns > 1}
            libraryLabel={libraryLabel}
            dsCatalog={dsCatalog}
            dsCatalogError={dsCatalogError}
            settings={settings}
            dsTest={dsTest}
            openSettings={() => setShowSettings(true)}
          />
        )}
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
  wcag: WcagState;
  heuristic: HeuristicState;
  selection: SelectionInfo;
  rechecked: boolean;
  libraryLabel: string | null;
  dsCatalog: DsCatalog | null;
  dsCatalogError: { message: string; hint: string } | null;
  settings: SettingsState | null;
  dsTest: TestState;
  openSettings: () => void;
}) {
  const { step, setStep, ingestion, inspection, screens, scan, setScan, wcag, heuristic, selection } =
    props;

  if (step === 'welcome') {
    return <Welcome onContinue={() => setStep('source')} />;
  }

  if (step === 'source') {
    return (
      <SourceStep
        settings={props.settings}
        test={props.dsTest}
        onContinue={() => {
          setStep('ds');
          send({ type: 'ingestion:retry' });
        }}
      />
    );
  }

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

  // FR-12: a REST-read catalog counts as a detected design system even when
  // the Plugin-API signals (variables/usage) found nothing.
  if (ingestion.summary.status === 'no-library' && !props.dsCatalog) {
    return (
      <NoLibrary
        counts={ingestion.summary.counts}
        rechecked={props.rechecked}
        onContinueAnyway={() => {
          setStep('inspect');
          send({ type: 'inspection:load' });
        }}
      />
    );
  }

  if (scan.phase === 'running') {
    return (
      <div role="status" aria-live="polite">
        <p className="eyebrow">Evaluating “{scan.frameName}”</p>
        <p className="h">Running three checks…</p>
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
          <div className="prog">
            <span className="ico ico-wait" aria-hidden="true">
              2
            </span>
            <div>
              <b>Accessibility</b>
              <div className="muted">Contrast, target size, text size</div>
            </div>
          </div>
          <div className="prog">
            <span className="ico ico-wait" aria-hidden="true">
              3
            </span>
            <div>
              <b>Heuristics (AI)</b>
              <div className="muted">Queued · via your provider</div>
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
        wcag={wcag}
        heuristic={heuristic}
        openSettings={props.openSettings}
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
        dsCatalog={props.dsCatalog}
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
      libraryLabel={props.libraryLabel}
      dsCatalog={props.dsCatalog}
      dsCatalogError={props.dsCatalogError}
      rechecked={props.rechecked}
      onContinue={() => {
        setStep('inspect');
        send({ type: 'inspection:load' });
      }}
    />
  );
}

function NoLibrary(props: {
  counts: IngestionSummary['counts'];
  rechecked: boolean;
  onContinueAnyway: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const localAssets =
    props.counts.localPaintStyles +
    props.counts.localTextStyles +
    props.counts.localEffectStyles +
    props.counts.localComponents;

  return (
    <div className="center">
      <p className="eyebrow">Step 2 of 5</p>
      <p className="h">No design-system library detected</p>
      <p className="muted">
        Sentinel looks for published variables from an enabled library, or library
        styles/components already used in this file. A library without published variables is
        only detectable once its styles or components are placed on this page.
        {localAssets > 0 && ` (Found ${localAssets} local styles/components — those are covered either way.)`}
      </p>
      {props.rechecked && (
        <p className="alert alert-bad mt12" role="status" aria-live="polite">
          Re-checked — still nothing detected. In Figma: Assets → Libraries, toggle your design
          system on for this file, or drop one of its components onto this page, then re-check.
        </p>
      )}
      <a className="btn btn-primary mt16" href={ENABLE_LIBRARY_HELP_URL} target="_blank" rel="noreferrer">
        How to enable a library
      </a>
      <button
        className="btn btn-ghost mt8"
        disabled={checking}
        aria-busy={checking}
        onClick={() => {
          setChecking(true);
          send({ type: 'ingestion:retry' });
        }}
      >
        {checking ? (
          <>
            <LoaderCircleIcon className="spin" />
            Re-checking…
          </>
        ) : (
          'I enabled one — re-check'
        )}
      </button>
      <button className="btn btn-ghost mt8" onClick={props.onContinueAnyway}>
        Continue anyway →
      </button>
      <p className="muted mt8">
        The consistency and accessibility checks still work — bound styles count as on-system.
      </p>
    </div>
  );
}

function DesignSystem(props: {
  summary: IngestionSummary;
  elapsedMs: number;
  libraryLabel: string | null;
  dsCatalog: DsCatalog | null;
  dsCatalogError: { message: string; hint: string } | null;
  rechecked: boolean;
  onContinue: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const { counts } = props.summary;
  const catalog = props.dsCatalog;
  return (
    <div>
      <p className="eyebrow">Step 2 of 5</p>
      <p className="h">Design system detected</p>
      <p className="muted">
        {catalog
          ? 'Read directly from your design system file via the Figma API.'
          : props.summary.detection === 'usage'
            ? `Library assets are in use in this file (checked in ${(props.elapsedMs / 1000).toFixed(1)}s). This reflects what's placed on the page — removing a library in Manage libraries doesn't remove assets already placed here.`
            : `Read from your enabled library in ${(props.elapsedMs / 1000).toFixed(1)}s.`}
      </p>

      {props.dsCatalogError && (
        <p className="alert alert-bad mt12" role="status">
          {props.dsCatalogError.message} <span className="hint">{props.dsCatalogError.hint}</span>
        </p>
      )}

      {props.rechecked && (
        <p className="alert alert-ok mt12" role="status" aria-live="polite">
          ✓ Re-checked just now.
          {props.summary.detection === 'usage' && !catalog && (
            <span className="hint">
              {' '}
              Library assets are still placed on this page, so detection stands — removing the
              library from Assets doesn’t remove placed assets. Delete them from the page, or set
              a design system source in Settings for enablement-accurate status.
            </span>
          )}
        </p>
      )}

      <dl className="card mt12">
        {catalog && (
          <div className="row libname">
            <dt>
              <b>{catalog.fileName}</b>
              <span className="tok-type">Verified via Figma API</span>
            </dt>
            <dd>
              <span className="chip chip-ok">✓ Verified</span>
            </dd>
          </div>
        )}
        {catalog && (
          <>
            <CountRow label="Published styles" value={catalog.styles.length} />
            <CountRow
              label="Published components"
              value={catalog.components.length + catalog.componentSets.length}
            />
          </>
        )}
        {props.summary.libraryNames.map((libraryName) => (
          <div className="row libname" key={libraryName}>
            <dt>
              <b>{libraryName}</b>
            </dt>
            <dd>
              <span className="chip chip-ok">✓ Enabled</span>
            </dd>
          </div>
        ))}
        {props.summary.detection === 'usage' && !catalog && <LibraryNameRow label={props.libraryLabel} />}
        {props.summary.detection === 'variables' && (
          <CountRow label="Library variable collections" value={counts.libraryCollections} />
        )}
        {counts.remoteStylesInUse > 0 && (
          <CountRow label="Library styles in use" value={counts.remoteStylesInUse} />
        )}
        {counts.remoteComponentsInUse > 0 && (
          <CountRow label="Library components in use" value={counts.remoteComponentsInUse} />
        )}
        <CountRow label="Color styles" value={counts.localPaintStyles} />
        <CountRow label="Text styles" value={counts.localTextStyles} />
        <CountRow label="Effect styles" value={counts.localEffectStyles} />
        <CountRow label="Components (this page)" value={counts.localComponents} />
      </dl>

      <button className="btn btn-primary mt16" onClick={props.onContinue}>
        Continue →
      </button>
      <button
        className="btn btn-ghost mt8"
        disabled={checking}
        aria-busy={checking}
        onClick={() => {
          setChecking(true);
          send({ type: 'ingestion:retry' });
        }}
      >
        {checking ? (
          <>
            <LoaderCircleIcon className="spin" />
            Re-checking…
          </>
        ) : (
          <>
            <RefreshCwIcon />
            Re-check design system
          </>
        )}
      </button>
      <p className="muted mt8 center-text">
        Changed libraries or the page? Re-check re-reads everything, including a configured
        Figma API source.
      </p>
    </div>
  );
}

/**
 * AGU-21: Figma exposes no name for variable-less libraries, so the user
 * names the detected library once; it persists in the file's plugin data.
 */
function LibraryNameRow(props: { label: string | null }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  if (props.label && !editing) {
    return (
      <div className="row libname">
        <dt>
          <b>{props.label}</b>
          <span className="tok-type">Named by you — Figma doesn’t expose this library’s name</span>
        </dt>
        <dd className="libname-actions">
          <span className="chip chip-ok">✓ In use</span>
          <button
            className="linklike"
            onClick={() => {
              setDraft(props.label ?? '');
              setEditing(true);
            }}
          >
            Rename
          </button>
        </dd>
      </div>
    );
  }

  return (
    <div className="libname">
      <div className="row">
        <dt>
          <b>Library in use on this page</b>
          <span className="tok-type">Placed assets — not the Manage-libraries toggle</span>
        </dt>
        <dd>
          <span className="chip chip-ok">✓ In use</span>
        </dd>
      </div>
      <p className="muted mt8">
        This library publishes no variables, so Figma doesn’t expose its name to plugins. Name it
        so you and your team can verify the right design system — saved with this file.
      </p>
      <div className="input mt8">
        <input
          aria-label="Library name"
          placeholder="e.g. DUPLICATED - AiSound - Design System"
          value={draft}
          maxLength={60}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && draft.trim()) {
              send({ type: 'library-label:set', label: draft });
              setEditing(false);
            }
          }}
        />
        <button
          className="linklike"
          disabled={!draft.trim()}
          onClick={() => {
            send({ type: 'library-label:set', label: draft });
            setEditing(false);
          }}
        >
          Save
        </button>
      </div>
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

const DS_STYLE_TYPE_LABEL: Record<string, string> = {
  FILL: 'DS color style',
  TEXT: 'DS text style',
  EFFECT: 'DS effect style',
  GRID: 'DS grid style'
};

function Inspection(props: {
  state: InspectionState;
  dsCatalog: DsCatalog | null;
  onContinue: () => void;
}) {
  const [tab, setTab] = useState<'tokens' | 'components'>('tokens');
  const { state } = props;

  // FR-12: merge the REST catalog (every published style/component) with
  // the Plugin-API rows.
  const catalogTokens: TokenRow[] = useMemo(
    () =>
      (props.dsCatalog?.styles ?? []).map((style) => ({
        name: style.name,
        type: DS_STYLE_TYPE_LABEL[style.styleType] ?? 'DS style',
        value: style.key.slice(0, 8)
      })),
    [props.dsCatalog]
  );
  const catalogComponents: ComponentRow[] = useMemo(
    () =>
      [...(props.dsCatalog?.componentSets ?? []), ...(props.dsCatalog?.components ?? [])].map(
        (component) => ({ name: component.name, key: component.key, variants: null })
      ),
    [props.dsCatalog]
  );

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

  const tokens = [...catalogTokens, ...state.tokens];
  const components = [...catalogComponents, ...state.components];

  return (
    <div>
      <p className="eyebrow">Step 3 of 5</p>
      <p className="h">Verify the read</p>
      {props.dsCatalog && (
        <p className="muted">
          Includes the full published catalog of “{props.dsCatalog.fileName}” (via Figma API).
        </p>
      )}
      <div className="tabs mt12" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'tokens'}
          className={tab === 'tokens' ? 'tab on' : 'tab'}
          onClick={() => setTab('tokens')}
        >
          Tokens · {tokens.length}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'components'}
          className={tab === 'components' ? 'tab on' : 'tab'}
          onClick={() => setTab('components')}
        >
          Components · {components.length}
        </button>
      </div>

      {tab === 'tokens' ? (
        tokens.length === 0 ? (
          <p className="alert alert-bad">No tokens found in the enabled library or local styles.</p>
        ) : (
          <ul className="card list scroll" aria-label="Design tokens">
            {tokens.map((token, index) => (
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
      ) : components.length === 0 ? (
        <p className="alert alert-bad">No components found on this page.</p>
      ) : (
        <ul className="card list scroll" aria-label="Components">
          {components.map((component, index) => (
            <li className="tok" key={`${component.key}-${index}`}>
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
        <p className="eyebrow">Step 4 of 5</p>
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
      <p className="eyebrow">Step 4 of 5</p>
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
const SEVERITY_LABEL: Record<number, string> = {
  1: 'Cosmetic',
  2: 'Minor',
  3: 'Major',
  4: 'Critical'
};

function Report(props: {
  frameName: string;
  result: ConsistencyResult;
  wcag: WcagState;
  heuristic: HeuristicState;
  openSettings: () => void;
  onBack: () => void;
}) {
  const { result, wcag, heuristic } = props;
  const band = scoreBand(result.score);

  return (
    <div>
      <div className="row">
        <p className="h">{props.frameName}</p>
        <span className={`chip chip-${band}`}>{BAND_LABEL[band]}</span>
      </div>

      <div className="scoretiles mt12">
        <div className="tile" role="status">
          <div className={`n ${band}`}>{result.score}%</div>
          <div className="l">Consistency</div>
        </div>
        <div className="tile" role="status">
          {wcag.phase === 'done' ? (
            <div className={`n ${scoreBand(wcag.result.score)}`}>{wcag.result.score}%</div>
          ) : (
            <div className="n muted-n">—</div>
          )}
          <div className="l">Access.</div>
        </div>
        <div className="tile" role="status">
          {heuristic.phase === 'done' ? (
            <div className={`n ${scoreBand(heuristic.evaluation.uhs)}`}>{heuristic.evaluation.uhs}</div>
          ) : heuristic.phase === 'skipped' ? (
            <div className="n muted-n small-n">Skipped</div>
          ) : (
            <div className="n muted-n">—</div>
          )}
          <div className="l">Heuristics</div>
        </div>
      </div>

      <details className="section" open={result.violations.length > 0}>
        <summary>
          Consistency <span className="count">{result.violations.length} issues</span>
        </summary>
        {result.violations.length === 0 ? (
          <p className="alert alert-ok">✓ Every design decision is bound to a token or style.</p>
        ) : (
          <ul className="issues scroll-tall">
            {result.violations.map((violation, index) => (
              <li className="issue" key={`${violation.nodeId}-${violation.property}-${index}`}>
                <div className="t">
                  {violation.nodeName}
                  <span className="chip chip-bad">{violation.property}</span>
                </div>
                {violation.detail && <div className="d">{violation.detail}</div>}
                {violation.recommendation !== undefined && (
                  <div className="rec">
                    {violation.recommendation !== null
                      ? `→ ${violation.recommendation}`
                      : 'No close match in your design system.'}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {result.attributions && result.attributions.length > 0 && (
          <details className="section">
            <summary>
              Verified design-system usage{' '}
              <span className="count">{result.attributions.length} layers</span>
            </summary>
            <ul className="issues scroll-tall">
              {result.attributions.map((attribution, index) => (
                <li className="issue" key={`${attribution.nodeId}-${attribution.property}-${index}`}>
                  <div className="t">
                    {attribution.nodeName}
                    <span className="chip chip-ok">{attribution.property}</span>
                  </div>
                  <div className="rec">✓ uses {attribution.assetName}</div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </details>

      <details className="section" open={wcag.phase === 'done' && wcag.result.issues.length > 0}>
        <summary>
          Accessibility{' '}
          <span className="count">
            {wcag.phase === 'done' ? `${wcag.result.issues.length} issues` : 'running…'}
          </span>
        </summary>
        {wcag.phase !== 'done' ? (
          <p className="muted">Checking contrast, target sizes, and text sizes…</p>
        ) : (
          <>
            {wcag.result.issues.length === 0 ? (
              <p className="alert alert-ok">
                ✓ {wcag.result.passedChecks} checks passed — no issues found.
              </p>
            ) : (
              <ul className="issues scroll-tall">
                {wcag.result.issues.map((issue, index) => (
                  <li className="issue" key={`${issue.nodeId}-${issue.check}-${index}`}>
                    <div className="t">
                      {issue.nodeName}
                      <span className="chip chip-warn">WCAG</span>
                    </div>
                    {issue.measured && (
                      <div className="d">
                        Measured {issue.measured} — needs ≥ {issue.required}.
                      </div>
                    )}
                    <div className="rec">→ {issue.fix}</div>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted mt8">
              This score covers the design-checkable subset of WCAG 2.2 AA — not runtime behaviors
              like focus order or screen-reader semantics.
            </p>
          </>
        )}
      </details>

      <details className="section" open>
        <summary>
          Heuristics (AI){' '}
          <span className="count">
            {heuristic.phase === 'done'
              ? `UHS ${heuristic.evaluation.uhs}`
              : heuristic.phase === 'skipped'
                ? 'skipped'
                : heuristic.phase === 'error'
                  ? 'error'
                  : '…'}
          </span>
        </summary>
        <HeuristicSection heuristic={heuristic} openSettings={props.openSettings} />
      </details>

      <button className="btn btn-secondary mt16" onClick={props.onBack}>
        ← Scan another frame
      </button>
    </div>
  );
}

function HeuristicSection(props: { heuristic: HeuristicState; openSettings: () => void }) {
  const { heuristic } = props;

  switch (heuristic.phase) {
    case 'idle':
    case 'running':
      return (
        <div className="card" role="status" aria-live="polite">
          <div className="prog">
            <span className="ico ico-run" aria-hidden="true">
              ▶
            </span>
            <div>
              <b>Evaluating with AI…</b>
              <div className="muted">Scoring Nielsen’s 10 heuristics from the screen image.</div>
            </div>
          </div>
        </div>
      );
    case 'skipped':
      return (
        <div className="card">
          <p className="muted">
            {heuristic.reason === 'not-configured'
              ? 'AI not configured — the consistency results above are unaffected.'
              : 'Skipped — the screen image was not sent.'}
          </p>
          {heuristic.reason === 'not-configured' ? (
            <button className="btn btn-secondary mt12" onClick={props.openSettings}>
              Set up AI provider
            </button>
          ) : (
            <button
              className="btn btn-secondary mt12"
              onClick={() => send({ type: 'heuristic:consent', granted: true })}
            >
              Send image & evaluate
            </button>
          )}
        </div>
      );
    case 'consent':
      return (
        <div className="card">
          <p className="muted">
            Sentinel will send this screen’s image to <b>{heuristic.providerLabel}</b> (your key,
            over HTTPS) to score the heuristics. Nothing else is sent, and only when you evaluate.
          </p>
          <button
            className="btn btn-primary mt12"
            onClick={() => send({ type: 'heuristic:consent', granted: true })}
          >
            Send image & evaluate
          </button>
          <button
            className="btn btn-ghost mt8"
            onClick={() => send({ type: 'heuristic:consent', granted: false })}
          >
            Skip AI evaluation
          </button>
        </div>
      );
    case 'error':
      return (
        <div className="card" role="alert">
          <p className="alert alert-bad">{heuristic.message}</p>
          <p className="muted mt8">{heuristic.hint}</p>
          <button className="btn btn-secondary mt12" onClick={() => send({ type: 'heuristic:retry' })}>
            Retry AI evaluation
          </button>
        </div>
      );
    case 'done': {
      const flagged = heuristic.evaluation.heuristics.filter((h) => h.severity > 0);
      return (
        <div>
          {flagged.length === 0 ? (
            <p className="alert alert-ok">✓ No heuristic violations found on this screen.</p>
          ) : (
            <ul className="issues scroll-tall">
              {flagged.map((h) => (
                <li className="issue" key={h.id}>
                  <div className="t">
                    {h.id} · {h.title}
                    <span className={h.severity >= 3 ? 'chip chip-bad' : 'chip chip-warn'}>
                      {SEVERITY_LABEL[h.severity]}
                    </span>
                  </div>
                  {h.finding && <div className="d">{h.finding}</div>}
                  {h.recommendation && <div className="rec">→ {h.recommendation}</div>}
                </li>
              ))}
            </ul>
          )}
          <p className="muted mt8">AI-generated — scores can vary between runs.</p>
        </div>
      );
    }
  }
}

/** AGU-35: the upfront page — every plugin open starts here. */
function Welcome(props: { onContinue: () => void }) {
  return (
    <div className="center welcome">
      <span className="logo logo-lg" aria-hidden="true">
        S
      </span>
      <p className="h welcome-title">Sentinel</p>
      <p className="eyebrow">Design Compliance Companion</p>
      <p className="muted mt12">
        Check any screen against your design system before handoff: a deterministic consistency
        scan, WCAG&nbsp;2.2 accessibility checks, and an AI evaluation of Nielsen’s 10 usability
        heuristics — one unified readiness report.
      </p>
      <button className="btn btn-primary mt16" onClick={props.onContinue}>
        Continue →
      </button>
    </div>
  );
}

/** P2 FR-11 / AGU-35: DS file URL + Figma PAT — now step 1 of the flow. */
function SourceStep(props: {
  settings: SettingsState | null;
  test: TestState;
  onContinue: () => void;
}) {
  const { test } = props;
  const dsSource = props.settings?.dsSource ?? null;
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [reveal, setReveal] = useState(false);

  return (
    <div>
      <p className="eyebrow">Step 1 of 5</p>
      <p className="h">Design system source</p>
      <p className="muted">
        Read your design system file directly via the Figma API — exact name and full catalog,
        even when the library publishes no variables. Your token stays on this device.
      </p>

      {dsSource && (
        <div className="card mt12">
          <div className="row">
            <span>
              <b>{dsSource.fileName}</b>
              <span className="tok-type">Verified via Figma API · token {dsSource.maskedToken}</span>
            </span>
            <span className="chip chip-ok">✓ Connected</span>
          </div>
        </div>
      )}

      <div className="field">
        <label className="label" htmlFor="ds-url">
          Design system file URL
        </label>
        <div className="input">
          <input
            id="ds-url"
            type="text"
            placeholder="https://www.figma.com/design/…"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="field">
        <label className="label" htmlFor="ds-token">
          Figma personal access token
        </label>
        <div className="input">
          <input
            id="ds-token"
            type={reveal ? 'text' : 'password'}
            placeholder="figd_…"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="off"
          />
          <button
            className="eye"
            aria-label={reveal ? 'Hide token' : 'Show token'}
            aria-pressed={reveal}
            onClick={() => setReveal((r) => !r)}
          >
            {reveal ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
        <p className="muted mt8">Figma → Settings → Security → Personal access tokens (file read scope).</p>
      </div>

      <button
        className={dsSource ? 'btn btn-secondary mt16' : 'btn btn-primary mt16'}
        disabled={test.phase === 'testing' || url.trim().length === 0 || token.trim().length === 0}
        onClick={() => send({ type: 'ds-source:save-and-test', url: url.trim(), token: token.trim() })}
      >
        {test.phase === 'testing' ? (
          <>
            <LoaderCircleIcon className="spin" />
            Testing…
          </>
        ) : (
          'Test & save source'
        )}
      </button>

      {test.phase === 'done' && (
        <p className={test.ok ? 'alert alert-ok mt12' : 'alert alert-bad mt12'} role="status">
          {test.ok ? '✓ ' : '✕ '}
          {test.message}
          {test.hint && <span className="hint"> {test.hint}</span>}
        </p>
      )}

      {dsSource && (
        <button className="btn btn-ghost mt8" onClick={() => send({ type: 'ds-source:clear' })}>
          Clear design system source
        </button>
      )}

      {dsSource ? (
        <button className="btn btn-primary mt16" onClick={props.onContinue}>
          Continue →
        </button>
      ) : (
        <>
          <button className="btn btn-ghost mt16" onClick={props.onContinue}>
            Skip — detect from this file instead
          </button>
          <p className="muted mt8 center-text">
            Without a source, Sentinel detects the design system from published variables or
            assets used in this file.
          </p>
        </>
      )}
    </div>
  );
}

function Settings(props: {
  settings: SettingsState | null;
  test: TestState;
  onBack: () => void;
}) {
  const { settings, test } = props;
  const [provider, setProvider] = useState<ProviderId>(settings?.provider ?? 'anthropic');
  const [key, setKey] = useState('');
  const [reveal, setReveal] = useState(false);

  useEffect(() => {
    if (settings) setProvider(settings.provider);
  }, [settings]);

  const keyHint = PROVIDERS.find((p) => p.id === provider)?.keyHint ?? '';

  return (
    <div>
      <p className="h">AI provider</p>
      <p className="muted">
        Used for the heuristic evaluation. Your key is stored on this device only and sent only to
        the selected provider over HTTPS.
      </p>

      <div className="select mt12" role="radiogroup" aria-label="AI provider">
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            role="radio"
            aria-checked={provider === p.id}
            className={provider === p.id ? 'opt on' : 'opt'}
            onClick={() => setProvider(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="field">
        <label className="label" htmlFor="api-key">
          API key
        </label>
        <div className="input">
          <input
            id="api-key"
            type={reveal ? 'text' : 'password'}
            placeholder={settings?.maskedKey ?? keyHint}
            value={key}
            onChange={(event) => setKey(event.target.value)}
            autoComplete="off"
          />
          <button
            className="eye"
            aria-label={reveal ? 'Hide key' : 'Show key'}
            aria-pressed={reveal}
            onClick={() => setReveal((r) => !r)}
          >
            {reveal ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
        {settings?.maskedKey && (
          <p className="muted mt8">Saved key: {settings.maskedKey}</p>
        )}
      </div>

      <button
        className="btn btn-primary mt16"
        disabled={test.phase === 'testing' || key.trim().length === 0}
        onClick={() => send({ type: 'settings:save-and-test', provider, key: key.trim() })}
      >
        {test.phase === 'testing' ? 'Testing…' : 'Test connection'}
      </button>

      {test.phase === 'done' && (
        <p className={test.ok ? 'alert alert-ok mt12' : 'alert alert-bad mt12'} role="status">
          {test.ok ? '✓ ' : '✕ '}
          {test.message}
          {test.hint && <span className="hint"> {test.hint}</span>}
        </p>
      )}

      {settings?.maskedKey && (
        <button className="btn btn-ghost mt8" onClick={() => send({ type: 'settings:clear' })}>
          Clear key
        </button>
      )}

      <p className="muted mt16">
        Looking for the design system source? It’s now step 1 of the flow — reopen the plugin or
        go back to reach it.
      </p>

      <button className="btn btn-secondary mt16" onClick={props.onBack}>
        ← Back
      </button>
    </div>
  );
}
