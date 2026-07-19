import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DsCatalog } from '../core/figmarest';
import {
  ActivityIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CircleMinusIcon,
  CirclePlusIcon,
  CircleXIcon,
  ClipboardIcon,
  EyeIcon,
  EyeOffIcon,
  LayoutGridIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  Maximize2Icon,
  Minimize2Icon,
  RefreshCwIcon,
  SettingsIcon
} from './icons';
import type { HeuristicEvaluation } from '../core/heuristics';
import {
  buildTokenSections,
  catalogStyleValue,
  dedupeVariableTokens,
  formatVariableValue,
  officialLabel,
  variableTypeLabel,
  type ComponentRow,
  type SectionRow,
  type TokenRow
} from '../core/inspection';
import { PROVIDERS, type ProviderId } from '../core/providers';
import type { ConsistencyResult, IngestionSummary } from '../core/types';
import type { WcagResult } from '../core/wcag';
import type {
  PartItem,
  PluginToUi,
  SelectionInfo,
  SettingsState,
  UiToPlugin
} from '../shared/messages';

const send = (message: UiToPlugin) => parent.postMessage({ pluginMessage: message }, '*');

/* AGU-39 (Preps): welcome, then a four-step flow - Source, Inspect,
   Select, Evaluate - shown in the persistent top step rail. */
type Step = 'welcome' | 'source' | 'inspect' | 'select' | 'evaluate';

const FLOW: { id: Step; label: string }[] = [
  { id: 'source', label: 'Source' },
  { id: 'inspect', label: 'Inspect' },
  { id: 'select', label: 'Select' },
  { id: 'evaluate', label: 'Evaluate' }
];

const FLOW_INDEX: Record<Step, number> = { welcome: -1, source: 0, inspect: 1, select: 2, evaluate: 3 };

type IngestionState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'done'; summary: IngestionSummary; elapsedMs: number };

type InspectionState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'done'; tokens: TokenRow[]; components: ComponentRow[] };

type PartsState =
  | { phase: 'idle' }
  | { phase: 'running'; frameName: string }
  | { phase: 'error'; message: string }
  | { phase: 'done'; frameId: string; recognized: PartItem[]; disengaged: PartItem[] };

type ScanState =
  | { phase: 'idle' }
  | { phase: 'blocked'; message: string }
  | { phase: 'running'; frameName: string }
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

export function App() {
  // AGU-35: every open starts fresh at the welcome screen (saved
  // credentials persist in clientStorage; only the flow resets).
  const [step, setStep] = useState<Step>('welcome');
  const [showSettings, setShowSettings] = useState(false);
  const [ingestion, setIngestion] = useState<IngestionState>({ phase: 'idle' });
  const [inspection, setInspection] = useState<InspectionState>({ phase: 'idle' });
  const [parts, setParts] = useState<PartsState>({ phase: 'idle' });
  const [scan, setScan] = useState<ScanState>({ phase: 'idle' });
  const [wcag, setWcag] = useState<WcagState>({ phase: 'pending' });
  const [heuristic, setHeuristic] = useState<HeuristicState>({ phase: 'idle' });
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [test, setTest] = useState<TestState>({ phase: 'idle' });
  const [dsTest, setDsTest] = useState<TestState>({ phase: 'idle' });
  const [templateTest, setTemplateTest] = useState<TestState>({ phase: 'idle' });
  const [iconsTest, setIconsTest] = useState<TestState>({ phase: 'idle' });
  const [dsCatalog, setDsCatalog] = useState<DsCatalog | null>(null);
  const [dsCatalogError, setDsCatalogError] = useState<{ message: string; hint: string } | null>(null);
  const [selection, setSelection] = useState<SelectionInfo>({ frameId: null, frameName: null });
  // AGU-53: outcome of the last locate/draw-remarks action on the canvas.
  const [remarksNotice, setRemarksNotice] = useState<{ ok: boolean; message: string } | null>(null);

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
        case 'selection':
          setSelection(message.selection);
          break;
        case 'parts:running':
          setParts({ phase: 'running', frameName: message.frameName });
          break;
        case 'parts:result':
          setParts({
            phase: 'done',
            frameId: message.frameId,
            recognized: message.recognized,
            disengaged: message.disengaged
          });
          break;
        case 'parts:error':
          setParts({ phase: 'error', message: message.message });
          break;
        case 'scan:running':
          setScan({ phase: 'running', frameName: message.frameName });
          setWcag({ phase: 'pending' });
          setHeuristic({ phase: 'idle' });
          setRemarksNotice(null);
          break;
        case 'remarks:result':
          setRemarksNotice({ ok: message.ok, message: message.message });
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
        case 'template-source:testing':
          setTemplateTest({ phase: 'testing' });
          break;
        case 'template-source:test-result':
          setTemplateTest({ phase: 'done', ok: message.ok, message: message.message, hint: message.hint });
          break;
        case 'icons-source:testing':
          setIconsTest({ phase: 'testing' });
          break;
        case 'icons-source:test-result':
          setIconsTest({ phase: 'done', ok: message.ok, message: message.message, hint: message.hint });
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

  // Select step: the user picks a frame on the canvas; classification runs
  // automatically for the current pick (H1 - no extra click needed).
  const lastPartsScanRef = useRef<string | null>(null);
  useEffect(() => {
    if (step !== 'select' || !selection.frameId) return;
    if (parts.phase === 'running') return;
    if (parts.phase === 'done' && parts.frameId === selection.frameId) return;
    // After an error, the same frame waits for the explicit Try-again button
    // (auto-rescanning a failing frame would loop); a newly picked frame scans.
    if (parts.phase === 'error' && lastPartsScanRef.current === selection.frameId) return;
    lastPartsScanRef.current = selection.frameId;
    send({ type: 'parts:scan', frameId: selection.frameId });
  }, [step, selection.frameId, parts]);

  const scanRunning = scan.phase === 'running';

  const navigateTo = (target: Step) => {
    if (scanRunning) return; // FR-08: an evaluation in flight blocks navigation.
    if (target !== 'evaluate' && (scan.phase === 'done' || scan.phase === 'blocked')) {
      setScan({ phase: 'idle' });
    }
    setStep(target);
  };

  if (showSettings) {
    return (
      <Settings
        settings={settings}
        test={test}
        onBack={() => {
          setTest({ phase: 'idle' });
          setShowSettings(false);
        }}
      />
    );
  }

  if (step === 'welcome') {
    return (
      <Welcome
        onOpenSettings={() => setShowSettings(true)}
        onContinue={() => {
          send({ type: 'ingestion:retry' });
          setStep('source');
        }}
      />
    );
  }

  return (
    <div className="app">
      <header className="chrome">
        <StepRail active={step} locked={scanRunning} onNavigate={navigateTo} />
        <button
          className="gear"
          aria-label="Settings"
          onClick={() => setShowSettings(true)}
        >
          <SettingsIcon size={24} />
        </button>
      </header>
      {/* AGU-46: the Inspect step must never page-scroll - only the token
          table scrolls, keeping Continue anchored and fully visible. */}
      <main className={step === 'inspect' ? 'body body-lock' : 'body'}>
        {step === 'source' && (
          <SourceStep
            settings={settings}
            test={dsTest}
            templateTest={templateTest}
            iconsTest={iconsTest}
            ingestion={ingestion}
            dsCatalog={dsCatalog}
            dsCatalogError={dsCatalogError}
            onContinue={() => {
              setStep('inspect');
              send({ type: 'inspection:load' });
            }}
          />
        )}
        {step === 'inspect' && (
          <InspectStep state={inspection} dsCatalog={dsCatalog} onContinue={() => setStep('select')} />
        )}
        {step === 'select' && (
          <SelectStep
            selection={selection}
            parts={parts}
            onRescan={() => {
              if (selection.frameId) send({ type: 'parts:scan', frameId: selection.frameId });
            }}
            onContinue={() => {
              setStep('evaluate');
              send({ type: 'scan:run' });
            }}
          />
        )}
        {step === 'evaluate' && (
          <EvaluateStep
            scan={scan}
            wcag={wcag}
            heuristic={heuristic}
            remarksNotice={remarksNotice}
            openSettings={() => setShowSettings(true)}
            onSelectNew={() => {
              setScan({ phase: 'idle' });
              setParts({ phase: 'idle' });
              setStep('select');
            }}
          />
        )}
      </main>
    </div>
  );
}

/** The persistent Source · Inspect · Select · Evaluate rail with caret. */
function StepRail(props: { active: Step; locked: boolean; onNavigate: (target: Step) => void }) {
  const activeIndex = FLOW_INDEX[props.active];
  return (
    <nav className="steps" aria-label={`Step ${activeIndex + 1} of ${FLOW.length}`}>
      <div className="steps-row">
        {FLOW.map(({ id, label }, index) => {
          const state = index === activeIndex ? 'active' : index < activeIndex ? 'done' : 'todo';
          const clickable = state === 'done' && !props.locked;
          return (
            <button
              key={id}
              className={`step ${state}`}
              disabled={!clickable && state !== 'active'}
              aria-current={state === 'active' ? 'step' : undefined}
              aria-label={state === 'done' ? `Back to ${label}` : label}
              onClick={() => {
                if (clickable) props.onNavigate(id);
              }}
            >
              {label}
              {state === 'active' && <span className="caret" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="rail" aria-hidden="true" />
    </nav>
  );
}

/** AGU-35/AGU-39: the upfront page - wordmark left, pitch + checklist right. */
function Welcome(props: { onContinue: () => void; onOpenSettings: () => void }) {
  return (
    <div className="welcome">
      <p className="wordmark">Preps</p>
      <button className="gear gear-float" aria-label="Settings" onClick={props.onOpenSettings}>
        <SettingsIcon size={24} />
      </button>
      <div className="welcome-pitch">
        <p className="welcome-title">Design Compliance Companion</p>
        <p className="muted">
          Helping you check any screen against your design system before handoff, one unified
          readiness report.
        </p>
        <ul className="welcome-checks">
          <li>
            <span className="checkbox" aria-hidden="true">
              <CheckIcon size={20} />
            </span>
            Design-system consistency scan
          </li>
          <li>
            <span className="checkbox" aria-hidden="true">
              <CheckIcon size={20} />
            </span>
            WCAG 2.2 accessibility checks
          </li>
          <li>
            <span className="checkbox" aria-hidden="true">
              <CheckIcon size={20} />
            </span>
            Intelligent usability heuristics evaluation
          </li>
        </ul>
        <button className="btn btn-primary" onClick={props.onContinue}>
          Get Started
        </button>
      </div>
    </div>
  );
}

/**
 * AGU-54/AGU-56: a checkbox-revealed complementary file link (template
 * compilation, icons library). Saved files extend the recognized-component
 * set during evaluation; they are never read into Inspect.
 */
function ComplementaryLinkField(props: {
  id: string;
  toggleLabel: string;
  fieldLabel: string;
  placeholder: string;
  caption: string;
  source: { fileKey: string; fileName: string } | null;
  test: TestState;
  onSave: (url: string) => void;
  onClear: () => void;
}) {
  const { source, test } = props;
  const [enabled, setEnabled] = useState(false);
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (source) setEnabled(true);
  }, [source]);

  return (
    <>
      <label className="tmpl-toggle">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => {
            setEnabled(event.target.checked);
            if (!event.target.checked && source) {
              setTouched(true);
              setUrl('');
              props.onClear();
            }
          }}
        />
        {props.toggleLabel}
      </label>
      {enabled && (
        <div className="linkfield">
          <div className="linkfield-head">
            <label className="label" htmlFor={props.id}>
              {props.fieldLabel}
            </label>
            <span className={source ? 'chip chip-ok' : 'chip'} role="status">
              {test.phase === 'testing' ? (
                <>
                  <LoaderCircleIcon className="spin" size={14} />
                  Checking…
                </>
              ) : source ? (
                <>
                  <CheckIcon size={14} />
                  Connected
                </>
              ) : (
                'Not connected'
              )}
            </span>
          </div>
          <div className={source ? 'input input-lg on' : 'input input-lg'}>
            <input
              id={props.id}
              type="text"
              placeholder={props.placeholder}
              value={touched || !source ? url : `https://www.figma.com/design/${source.fileKey}`}
              onChange={(event) => {
                setTouched(true);
                setUrl(event.target.value);
              }}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData('text').trim();
                if (!pasted) return;
                event.preventDefault();
                setTouched(true);
                setUrl(pasted);
                props.onSave(pasted);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && url.trim()) props.onSave(url.trim());
              }}
              autoComplete="off"
            />
            {(touched ? url : source) && (
              <button
                className="infield"
                aria-label={`Clear ${props.fieldLabel.toLowerCase()}`}
                onClick={() => {
                  setTouched(true);
                  setUrl('');
                  if (source) props.onClear();
                }}
              >
                <CircleXIcon size={24} />
              </button>
            )}
          </div>
          <p className="caption">{props.caption}</p>
          {test.phase === 'done' && (
            <p className={test.ok ? 'caption' : 'alert alert-bad'} role="status">
              {test.message}
              {!test.ok && test.hint && <span className="hint"> {test.hint}</span>}
            </p>
          )}
        </div>
      )}
    </>
  );
}

/** Source: file link only - the PAT lives in Settings (owner decision). */
function SourceStep(props: {
  settings: SettingsState | null;
  test: TestState;
  templateTest: TestState;
  iconsTest: TestState;
  ingestion: IngestionState;
  dsCatalog: DsCatalog | null;
  dsCatalogError: { message: string; hint: string } | null;
  onContinue: () => void;
}) {
  const { test, ingestion, templateTest, iconsTest } = props;
  const dsSource = props.settings?.dsSource ?? null;
  const templateSource = props.settings?.templateSource ?? null;
  const iconsSource = props.settings?.iconsSource ?? null;
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  // AGU-40: shown when the Paste button can't read the clipboard (the plugin
  // iframe blocks the async clipboard API) - the action must stay perceivable.
  const [pasteBlocked, setPasteBlocked] = useState(false);
  // AGU-39: signed S3 thumbnail URLs expire - fall back to the icon chip.
  const [thumbBroken, setThumbBroken] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const shownUrl =
    touched || !dsSource ? url : `https://www.figma.com/design/${dsSource.fileKey}`;
  const connected = dsSource !== null;
  const testing = test.phase === 'testing';

  const runTest = (candidate: string) => {
    if (!candidate.trim()) return;
    send({ type: 'ds-source:save-and-test', url: candidate.trim() });
  };

  const counts = ingestion.phase === 'done' ? ingestion.summary.counts : null;
  const noneInUse =
    counts !== null && counts.remoteStylesInUse === 0 && counts.remoteComponentsInUse === 0;
  const localStyles = counts
    ? counts.localPaintStyles + counts.localTextStyles + counts.localEffectStyles
    : null;

  return (
    <div className="screen">
      <div className="intro">
        <h1 className="h1">Design system source</h1>
        <p className="muted">
          Read your design system directly via the Figma API - each name and full catalog, your
          token stays on this device.
        </p>
      </div>

      <div className="linkfield">
        <div className="linkfield-head">
          <label className="label" htmlFor="ds-url">
            My design system figma file link
          </label>
          <span className={connected ? 'chip chip-ok' : 'chip'} role="status">
            {testing ? (
              <>
                <LoaderCircleIcon className="spin" size={14} />
                Checking…
              </>
            ) : connected ? (
              <>
                <CheckIcon size={14} />
                Connected
              </>
            ) : (
              'Not connected'
            )}
          </span>
        </div>
        <div className={connected ? 'input input-lg on' : 'input input-lg'}>
          <input
            id="ds-url"
            ref={inputRef}
            type="text"
            placeholder="Paste your figma file link here"
            value={shownUrl}
            onChange={(event) => {
              setTouched(true);
              setPasteBlocked(false);
              setUrl(event.target.value);
            }}
            onPaste={(event) => {
              // AGU-40: ⌘V is the paste path in the sandboxed iframe - fill
              // the field and test the connection in one gesture (per mock).
              const pasted = event.clipboardData.getData('text').trim();
              if (!pasted) return;
              event.preventDefault();
              setTouched(true);
              setPasteBlocked(false);
              setUrl(pasted);
              runTest(pasted);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') runTest(shownUrl);
            }}
            autoComplete="off"
          />
          {shownUrl ? (
            <button
              className="infield"
              aria-label="Clear link"
              onClick={() => {
                setTouched(true);
                setUrl('');
                if (dsSource) send({ type: 'ds-source:clear' });
                inputRef.current?.focus();
              }}
            >
              <CircleXIcon size={24} />
            </button>
          ) : (
            <button
              className="btn btn-mini"
              onClick={async () => {
                try {
                  const text = await navigator.clipboard.readText();
                  if (text.trim()) {
                    setTouched(true);
                    setPasteBlocked(false);
                    setUrl(text.trim());
                    runTest(text);
                    return;
                  }
                } catch {
                  // AGU-40: the plugin iframe blocks clipboard reads - fall
                  // through to the visible ⌘V hint instead of failing silently.
                }
                setPasteBlocked(true);
                inputRef.current?.focus();
              }}
            >
              <ClipboardIcon size={16} />
              Paste
            </button>
          )}
        </div>
        {pasteBlocked && (
          <p className="caption paste-hint" role="status" aria-live="polite">
            Figma blocks plugins from reading the clipboard - the field is focused, just press
            ⌘V (Ctrl+V on Windows).
          </p>
        )}
        {test.phase === 'done' && !test.ok && (
          <p className="alert alert-bad" role="alert">
            {test.message}
            {test.hint && <span className="hint"> {test.hint}</span>}
          </p>
        )}
        {props.dsCatalogError && (
          <p className="alert alert-bad" role="alert">
            {props.dsCatalogError.message} <span className="hint">{props.dsCatalogError.hint}</span>
          </p>
        )}

        {/* AGU-54/AGU-56: complementary files - their components are
            recognized during evaluation, but Inspect reads only the main
            design system link above. */}
        <ComplementaryLinkField
          id="tmpl-url"
          toggleLabel="Add a template file"
          fieldLabel="My template file link"
          placeholder="Paste your template file link here"
          caption="Screens built from your design system - its components count as recognized, but Inspect reads only the design system link above."
          source={templateSource}
          test={templateTest}
          onSave={(link) => send({ type: 'template-source:save-and-test', url: link })}
          onClear={() => send({ type: 'template-source:clear' })}
        />
        <ComplementaryLinkField
          id="icons-url"
          toggleLabel="Add an icons library"
          fieldLabel="My icons library link"
          placeholder="Paste your icons library link here"
          caption="Published icons count as recognized components, but Inspect reads only the design system link above."
          source={iconsSource}
          test={iconsTest}
          onSave={(link) => send({ type: 'icons-source:save-and-test', url: link })}
          onClear={() => send({ type: 'icons-source:clear' })}
        />
      </div>

      <div className="actions">
        <button
          className="btn btn-primary"
          disabled={!connected && !shownUrl.trim()}
          onClick={() => {
            if (connected) {
              props.onContinue();
            } else {
              runTest(shownUrl);
            }
          }}
        >
          {connected ? (
            <>
              Continue
              <ArrowRightIcon size={18} />
            </>
          ) : (
            'Connect'
          )}
        </button>
      </div>

      {connected && (
        <section className="catalog" aria-label="Detected design system">
          <div className="catalog-head">
            <span className="catalog-art" aria-hidden="true">
              {props.dsCatalog?.thumbnailUrl && !thumbBroken ? (
                <img
                  className="catalog-thumb"
                  src={props.dsCatalog.thumbnailUrl}
                  alt=""
                  onError={() => setThumbBroken(true)}
                />
              ) : (
                <LayoutGridIcon size={28} />
              )}
            </span>
            <div>
              <p className="catalog-name">
                {props.dsCatalog?.fileName ?? dsSource.fileName}
                <button
                  className="linklike refresh"
                  aria-label="Re-read design system"
                  disabled={ingestion.phase === 'loading'}
                  onClick={() => send({ type: 'ingestion:retry' })}
                >
                  <RefreshCwIcon size={18} className={ingestion.phase === 'loading' ? 'spin' : undefined} />
                </button>
              </p>
              <p className="caption" role="status" aria-live="polite">
                {ingestion.phase === 'loading'
                  ? 'Re-reading…'
                  : props.dsCatalog
                    ? `Last update ${new Date(props.dsCatalog.fetchedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                    : 'Verified via Figma API'}
              </p>
            </div>
          </div>
          <dl className="stats">
            <div className="stat">
              <dt>Published styles</dt>
              <dd>{props.dsCatalog ? props.dsCatalog.styles.length : '-'}</dd>
            </div>
            <div className="stat">
              <dt>Library components in use</dt>
              <dd>{counts ? counts.remoteComponentsInUse : '-'}</dd>
            </div>
            <div className="stat">
              <dt>Published components</dt>
              <dd>
                {props.dsCatalog
                  ? props.dsCatalog.components.length + props.dsCatalog.componentSets.length
                  : '-'}
              </dd>
            </div>
            <div className="stat">
              <dt>Local styles</dt>
              <dd>{localStyles ?? '-'}</dd>
            </div>
            <div className="stat">
              <dt>Library styles in use</dt>
              <dd>{counts ? counts.remoteStylesInUse : '-'}</dd>
            </div>
            <div className="stat">
              <dt>Components (this page)</dt>
              <dd>{counts ? counts.localComponents : '-'}</dd>
            </div>
            <div className="stat">
              <dt>Library variable collections</dt>
              <dd>{counts ? counts.libraryCollections : '-'}</dd>
            </div>
          </dl>
          {/* AGU-43 diagnostic: which libraries the Plugin API actually sees
              as publishing variables - names the enabled library by name so
              a "0 collections despite toggling Assets on" report is provable. */}
          {ingestion.phase === 'done' && (
            <p className="caption center-text">
              {ingestion.summary.libraryNames.length > 0
                ? `Variable-publishing libraries seen by the plugin: ${ingestion.summary.libraryNames.join(', ')}`
                : 'The plugin currently sees no variable-publishing libraries enabled in this file.'}
            </p>
          )}
          {noneInUse && (
            <p className="alert alert-bad" role="status">
              <CircleXIcon size={14} />
              No design system components used in this page
            </p>
          )}
          {ingestion.phase === 'error' && (
            <p className="alert alert-bad" role="alert">
              {ingestion.message}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

const DS_STYLE_TYPE_LABEL: Record<string, string> = {
  FILL: 'DS color style',
  TEXT: 'DS text style',
  EFFECT: 'DS effect style',
  GRID: 'DS grid style'
};

/** Inspect: "Verify the read" - tokens/components pulled from the catalog + file. */
function InspectStep(props: {
  state: InspectionState;
  dsCatalog: DsCatalog | null;
  onContinue: () => void;
}) {
  const [tab, setTab] = useState<'tokens' | 'components'>('tokens');
  // AGU-46: fullscreen (current window size) reading mode for the table.
  const [maximized, setMaximized] = useState(false);
  const zoomRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const wasMaximized = useRef(false);
  // Rect captured just before a mode switch; the FLIP effect consumes it.
  const flipFrom = useRef<DOMRect | null>(null);
  const { state } = props;

  const setMode = (next: boolean) => {
    flipFrom.current = bodyRef.current?.getBoundingClientRect() ?? null;
    setMaximized(next);
  };

  useEffect(() => {
    if (!maximized) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maximized]);

  // Keyboard users keep their place across the mode switch (skip mount).
  useEffect(() => {
    if (wasMaximized.current !== maximized) zoomRef.current?.focus();
    wasMaximized.current = maximized;
  }, [maximized]);

  // FLIP: the section visibly grows from its inline rect into the full
  // window and shrinks back - the class flip alone would jump (static
  // position <-> fixed), so animate the delta transform to identity.
  useLayoutEffect(() => {
    const el = bodyRef.current;
    const first = flipFrom.current;
    flipFrom.current = null;
    if (!el || !first) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    const sx = first.width / last.width;
    const sy = first.height / last.height;
    el.style.transformOrigin = 'top left';
    el.style.zIndex = '40';
    const animation = el.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
    );
    animation.onfinish = () => {
      el.style.transformOrigin = '';
      el.style.zIndex = '';
    };
  }, [maximized]);

  // AGU-41: real Variables first (what the user actually compares against
  // Figma's own Variables panel), Styles after.
  const catalogVariables: TokenRow[] = useMemo(
    () =>
      (props.dsCatalog?.variables ?? []).map((variable) => ({
        name: variable.name,
        type: variableTypeLabel(variable.resolvedType),
        ...formatVariableValue(variable.resolvedType, variable.value)
      })),
    [props.dsCatalog]
  );
  const catalogTokens: TokenRow[] = useMemo(
    () =>
      (props.dsCatalog?.styles ?? []).map((style) => ({
        name: style.name,
        type: DS_STYLE_TYPE_LABEL[style.styleType] ?? 'DS style',
        ...catalogStyleValue(style)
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
        <LoaderCircleIcon className="spin big" size={32} />
        <p className="h2">Reading token details…</p>
        <p className="muted">Variable values and component variants.</p>
      </div>
    );
  }

  if (state.phase === 'error') {
    return (
      <div className="center" role="alert">
        <p className="h2">Couldn’t read token details</p>
        <p className="muted">{state.message}</p>
        <button className="btn btn-primary" onClick={() => send({ type: 'inspection:load' })}>
          Try again
        </button>
      </div>
    );
  }

  // AGU-41: REST (Enterprise-plan catalog) and an Assets-enabled library
  // can both surface the same variable at once - collapse repeats by name.
  const tokens = dedupeVariableTokens([...catalogVariables, ...catalogTokens, ...state.tokens]);
  const components = [...catalogComponents, ...state.components];

  // AGU-51: both tabs normalize into one display shape for the section table.
  const tokenDisplayRows: DisplayRow[] = tokens.map((row) => ({
    name: row.name,
    label: officialLabel(row.type),
    caption: row.type,
    value: row.value,
    color: row.color
  }));
  // AGU-51 follow-up: no value column on the Components tab.
  const componentDisplayRows: DisplayRow[] = components.map((component) => ({
    name: component.name,
    label: 'Components',
    caption: component.variants ?? 'No variants'
  }));

  return (
    <div className="screen">
      {!maximized && (
        <div className="intro">
          <h1 className="h1">Verify the read</h1>
          <p className="muted">Here below is what your design system contains:</p>
        </div>
      )}

      {/* AGU-46: maximized, the same section becomes a full-window overlay -
          tab selection and list state carry over because nothing remounts. */}
      <div ref={bodyRef} className={maximized ? 'inspect-body max' : 'inspect-body'}>
        <div className="tabs-row">
          <div className="tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === 'tokens'}
              className={tab === 'tokens' ? 'tab on' : 'tab'}
              onClick={() => setTab('tokens')}
            >
              <ListChecksIcon size={16} />
              Tokens · {tokens.length}
            </button>
            <button
              role="tab"
              aria-selected={tab === 'components'}
              className={tab === 'components' ? 'tab on' : 'tab'}
              onClick={() => setTab('components')}
            >
              <LayoutGridIcon size={16} />
              Components · {components.length}
            </button>
          </div>
          <button
            ref={zoomRef}
            className="table-zoom"
            aria-label={maximized ? 'Restore table' : 'Maximize table'}
            onClick={() => setMode(!maximized)}
          >
            {maximized ? <Minimize2Icon size={18} /> : <Maximize2Icon size={18} />}
          </button>
        </div>

        <div className="table-head">
          <span>Variable Name</span>
          {tab === 'tokens' && <span>Value</span>}
        </div>
        {tab === 'tokens' ? (
          tokens.length === 0 ? (
            <p className="alert alert-bad">No tokens found in the connected design system or local styles.</p>
          ) : (
            <TokenTable key="tokens" ariaLabel="Design tokens" rows={tokenDisplayRows} />
          )
        ) : components.length === 0 ? (
          <p className="alert alert-bad">No components found in the connected design system or on this page.</p>
        ) : (
          <TokenTable key="components" ariaLabel="Components" rows={componentDisplayRows} />
        )}
      </div>

      {!maximized && (
        <div className="actions">
          <button className="btn btn-primary" onClick={props.onContinue}>
            Continue
            <ArrowRightIcon size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

interface DisplayRow {
  name: string;
  /** Section heading ("official label") this row belongs to. */
  label: string;
  caption: string;
  /** Absent on rows without a value column (Components tab). */
  value?: string;
  color?: string;
}

/**
 * AGU-51 (Figma 92-3452): the Official label / Parent / Child token table.
 * Child groups collapse/expand; collapse state is keyed by the stable
 * section path so it survives re-renders within a tab.
 */
function TokenTable(props: { ariaLabel: string; rows: DisplayRow[] }) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const sections = useMemo(() => buildTokenSections(props.rows, (row) => row.label), [props.rows]);

  const toggle = (path: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const rowList = (rows: SectionRow<DisplayRow>[], indented: boolean, key: string) => (
    <ul className={indented ? 'tgroup indent' : 'tgroup'} key={key}>
      {rows.map((row, index) => (
        <li className="trow" key={`${row.item.name}-${index}`}>
          <span className="tcell tcell-name">
            {row.leafName}
            <span className="tcaption">{row.item.caption}</span>
          </span>
          {row.item.value !== undefined && (
            <span className="tcell tcell-value">
              {row.item.color && (
                <span className="swatch" style={{ background: row.item.color }} aria-hidden="true" />
              )}
              {row.item.value}
            </span>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="ttable scroll" aria-label={props.ariaLabel}>
      {sections.map((section) => (
        <section className="tsection" key={section.label}>
          <h2 className="tsection-label">{section.label}</h2>
          {section.blocks.map((block, index) =>
            block.kind === 'parent' ? (
              <p className="tparent" key={`p-${index}`}>
                {block.label}
              </p>
            ) : block.kind === 'rows' ? (
              rowList(block.rows, false, `r-${index}`)
            ) : (
              <div className="tchild" key={block.path}>
                <button
                  className="tchild-head"
                  aria-expanded={!collapsed.has(block.path)}
                  onClick={() => toggle(block.path)}
                >
                  {collapsed.has(block.path) ? <CirclePlusIcon size={16} /> : <CircleMinusIcon size={16} />}
                  {block.label}
                </button>
                {!collapsed.has(block.path) && rowList(block.rows, true, block.path)}
              </div>
            )
          )}
        </section>
      ))}
    </div>
  );
}

/** Select: pick a frame on the canvas; parts classify into the two tabs. */
function SelectStep(props: {
  selection: SelectionInfo;
  parts: PartsState;
  onRescan: () => void;
  onContinue: () => void;
}) {
  const [tab, setTab] = useState<'recognized' | 'disengaged'>('recognized');
  const { parts, selection } = props;
  const done = parts.phase === 'done';
  const list = done ? (tab === 'recognized' ? parts.recognized : parts.disengaged) : [];

  return (
    <div className="screen">
      <div className="intro">
        <h1 className="h1">Choose a screen</h1>
        <p className="muted">
          Select a screen from your Figma canvas, <b className="accent">Preps</b> will tell you
          which components are attached and not attached to the design system.
        </p>
      </div>

      <div className="tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'recognized'}
          className={tab === 'recognized' ? 'tab on' : 'tab'}
          onClick={() => setTab('recognized')}
        >
          <CheckIcon size={16} />
          Recognized{done ? ` · ${parts.recognized.length}` : ''}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'disengaged'}
          className={tab === 'disengaged' ? 'tab on' : 'tab'}
          onClick={() => setTab('disengaged')}
        >
          <CircleXIcon size={16} />
          Disengaged{done ? ` · ${parts.disengaged.length}` : ''}
        </button>
      </div>

      {!selection.frameId && parts.phase !== 'done' && parts.phase !== 'running' && (
        <div className="center grow" role="status" aria-live="polite">
          <p className="muted">
            Click a top-level frame on your canvas - Preps picks it up automatically.
          </p>
        </div>
      )}

      {parts.phase === 'running' && (
        <div className="center grow" role="status" aria-live="polite">
          <LoaderCircleIcon className="spin" size={24} />
          <p className="muted">Scanning layers</p>
        </div>
      )}

      {parts.phase === 'error' && (
        <div className="center grow" role="alert">
          <p className="alert alert-bad">{parts.message}</p>
          <button className="btn btn-secondary" onClick={props.onRescan}>
            Try again
          </button>
        </div>
      )}

      {done && (
        <>
          <p className="caption center-text" role="status" aria-live="polite">
            {selection.frameName ? `Scanned “${selection.frameName}”` : 'Scanned the selected frame'}
            {' - pick another frame on the canvas to rescan.'}
          </p>
          {list.length === 0 ? (
            <p className="muted center-text grow">
              {tab === 'recognized'
                ? 'No design-system components recognized in this frame.'
                : 'Nothing disengaged - every part traces to your design system.'}
            </p>
          ) : (
            <ul className="parts scroll grow" aria-label={`${tab} parts`}>
              {list.map((part) => (
                <PartTile key={part.nodeId} part={part} />
              ))}
            </ul>
          )}
        </>
      )}

      <div className="actions">
        <button className="btn btn-primary" disabled={!done} onClick={props.onContinue}>
          Continue to evaluate
          <ArrowRightIcon size={18} />
        </button>
      </div>
    </div>
  );
}

const PART_REASON_LABEL: Record<PartItem['reason'], string> = {
  'ds-match': 'Design system',
  'foreign-library': 'Different library',
  'local-component': 'Local component',
  unbound: 'No component'
};

function PartTile(props: { part: PartItem }) {
  const { part } = props;
  const url = useMemo(
    () =>
      part.thumbnail
        ? URL.createObjectURL(new Blob([new Uint8Array(part.thumbnail)], { type: 'image/png' }))
        : null,
    [part.thumbnail]
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );

  return (
    <li className="part">
      {url ? (
        <img className="part-img" src={url} alt="" />
      ) : (
        <span className="part-img part-fallback" aria-hidden="true" />
      )}
      <span className="part-name">{part.assetName ?? part.nodeName}</span>
      <span className="part-sub">{PART_REASON_LABEL[part.reason]}</span>
    </li>
  );
}

function scoreBand(score: number): 'ok' | 'warn' | 'bad' {
  if (score >= 85) return 'ok';
  if (score >= 60) return 'warn';
  return 'bad';
}

const SEVERITY_LABEL: Record<number, string> = {
  1: 'Cosmetic',
  2: 'Minor',
  3: 'Major',
  4: 'Critical'
};

/** AGU-52: which analysis produced an issue - the score chips filter on it. */
type IssueCategory = 'consistency' | 'accessibility' | 'heuristic';

const ISSUE_CATEGORY_LABEL: Record<IssueCategory, string> = {
  consistency: 'consistency',
  accessibility: 'accessibility',
  heuristic: 'usability heuristic'
};

interface MergedIssue {
  key: string;
  category: IssueCategory;
  /** AGU-53: canvas layer behind the issue; absent for screen-level findings. */
  nodeId?: string;
  title: string;
  chip: string;
  chipTone: 'bad' | 'warn';
  detail: string | null;
  recommendation: string | null;
}

/** Evaluate: progress cards while running, then chips + one merged issue list. */
function EvaluateStep(props: {
  scan: ScanState;
  wcag: WcagState;
  heuristic: HeuristicState;
  remarksNotice: { ok: boolean; message: string } | null;
  openSettings: () => void;
  onSelectNew: () => void;
}) {
  const { scan, wcag, heuristic } = props;

  if (scan.phase === 'blocked') {
    return (
      <div className="center grow" role="alert">
        <p className="alert alert-bad">{scan.message}</p>
        <button className="btn btn-secondary" onClick={props.onSelectNew}>
          <ArrowLeftIcon size={18} />
          Select a screen
        </button>
      </div>
    );
  }

  const heuristicSettled =
    heuristic.phase === 'done' || heuristic.phase === 'skipped' || heuristic.phase === 'error';
  const allDone = scan.phase === 'done' && wcag.phase === 'done' && heuristicSettled;

  if (!allDone) {
    return (
      <div className="screen">
        <div className="intro">
          <h1 className="h1">Advanced Evaluation</h1>
          <p className="muted">
            Preps is currently running advanced checks, the screen image is sent only to your
            chosen AI provider, only for the heuristic check.
          </p>
        </div>
        <div className="prog-list" role="status" aria-live="polite">
          <div className="prog-card">
            <span className={scan.phase === 'done' ? 'prog-ico done' : 'prog-ico run'} aria-hidden="true">
              {scan.phase === 'done' ? <CheckIcon size={16} /> : <LoaderCircleIcon className="spin" size={16} />}
            </span>
            <div className="prog-copy">
              <b>Consistency</b>
              <span className="caption">
                {scan.phase === 'done'
                  ? `${scan.result.nodesScanned} layers checked`
                  : 'Checking bound tokens and styles'}
              </span>
            </div>
            {scan.phase === 'done' && (
              <span className={`prog-score ${scoreBand(scan.result.score)}`}>{scan.result.score}%</span>
            )}
          </div>
          <div className="prog-card">
            <span className={wcag.phase === 'done' ? 'prog-ico done' : scan.phase === 'done' ? 'prog-ico run' : 'prog-ico wait'} aria-hidden="true">
              {wcag.phase === 'done' ? (
                <CheckIcon size={16} />
              ) : scan.phase === 'done' ? (
                <LoaderCircleIcon className="spin" size={16} />
              ) : (
                <ActivityIcon size={16} />
              )}
            </span>
            <div className="prog-copy">
              <b>Accessibility WCAG 2.2</b>
              <span className="caption">
                {wcag.phase === 'done' ? `${wcag.result.totalChecks} checks run` : 'Contrast, target size, text size'}
              </span>
            </div>
            {wcag.phase === 'done' && (
              <span className={`prog-score ${scoreBand(wcag.result.score)}`}>{wcag.result.score}%</span>
            )}
          </div>
          <HeuristicCard heuristic={heuristic} openSettings={props.openSettings} />
        </div>
      </div>
    );
  }

  return (
    <EvaluateReport
      scan={scan}
      wcag={wcag}
      heuristic={heuristic}
      remarksNotice={props.remarksNotice}
      onSelectNew={props.onSelectNew}
    />
  );
}

function HeuristicCard(props: { heuristic: HeuristicState; openSettings: () => void }) {
  const { heuristic } = props;
  switch (heuristic.phase) {
    case 'consent':
      return (
        <div className="prog-card tall">
          <span className="prog-ico wait" aria-hidden="true">
            <ActivityIcon size={16} />
          </span>
          <div className="prog-copy">
            <b>Usability Heuristic</b>
            <span className="caption">
              Preps sends this screen’s image to {heuristic.providerLabel} (your key, over HTTPS) to
              score Nielsen’s 10 heuristics. Nothing else is sent.
            </span>
            <span className="row-gap">
              <button
                className="btn btn-mini btn-primary"
                onClick={() => send({ type: 'heuristic:consent', granted: true })}
              >
                Send image & evaluate
              </button>
              <button
                className="btn btn-mini"
                onClick={() => send({ type: 'heuristic:consent', granted: false })}
              >
                Skip
              </button>
            </span>
          </div>
        </div>
      );
    case 'error':
      return (
        <div className="prog-card tall" role="alert">
          <span className="prog-ico bad" aria-hidden="true">
            <CircleXIcon size={16} />
          </span>
          <div className="prog-copy">
            <b>Usability Heuristic</b>
            <span className="caption">
              {heuristic.message} {heuristic.hint}
            </span>
            <span className="row-gap">
              <button className="btn btn-mini" onClick={() => send({ type: 'heuristic:retry' })}>
                Retry
              </button>
            </span>
          </div>
        </div>
      );
    case 'skipped':
      return (
        <div className="prog-card">
          <span className="prog-ico wait" aria-hidden="true">
            <ActivityIcon size={16} />
          </span>
          <div className="prog-copy">
            <b>Usability Heuristic</b>
            <span className="caption">
              {heuristic.reason === 'not-configured'
                ? 'AI not configured - add a provider key in Settings.'
                : 'Skipped - the screen image was not sent.'}
            </span>
            {heuristic.reason === 'not-configured' && (
              <span className="row-gap">
                <button className="btn btn-mini" onClick={props.openSettings}>
                  Set up AI provider
                </button>
              </span>
            )}
          </div>
        </div>
      );
    case 'running':
      return (
        <div className="prog-card">
          <span className="prog-ico run" aria-hidden="true">
            <LoaderCircleIcon className="spin" size={16} />
          </span>
          <div className="prog-copy">
            <b>Usability Heuristic</b>
            <span className="caption">Scoring Nielsen’s 10 heuristics from the screen image</span>
          </div>
        </div>
      );
    case 'done':
      return (
        <div className="prog-card">
          <span className="prog-ico done" aria-hidden="true">
            <CheckIcon size={16} />
          </span>
          <div className="prog-copy">
            <b>Usability Heuristic</b>
            <span className="caption">Nielsen’s 10 heuristics scored</span>
          </div>
          <span className={`prog-score ${scoreBand(heuristic.evaluation.uhs)}`}>
            {heuristic.evaluation.uhs}
          </span>
        </div>
      );
    default:
      return (
        <div className="prog-card">
          <span className="prog-ico wait" aria-hidden="true">
            <ActivityIcon size={16} />
          </span>
          <div className="prog-copy">
            <b>Usability Heuristic</b>
            <span className="caption">Queued</span>
          </div>
        </div>
      );
  }
}

function EvaluateReport(props: {
  scan: Extract<ScanState, { phase: 'done' }>;
  wcag: WcagState;
  heuristic: HeuristicState;
  remarksNotice: { ok: boolean; message: string } | null;
  onSelectNew: () => void;
}) {
  const { scan, wcag, heuristic } = props;
  // AGU-52: the score chips double as category filters; the active chip
  // clicked again clears back to all issues.
  const [filter, setFilter] = useState<IssueCategory | null>(null);
  const toggleFilter = (category: IssueCategory) =>
    setFilter((current) => (current === category ? null : category));

  const issues: MergedIssue[] = [];
  for (const [index, violation] of scan.result.violations.entries()) {
    issues.push({
      key: `c-${violation.nodeId}-${violation.property}-${index}`,
      category: 'consistency',
      nodeId: violation.nodeId,
      title: violation.nodeName,
      chip: violation.property,
      chipTone: 'bad',
      detail: violation.detail ?? null,
      recommendation:
        violation.recommendation !== undefined
          ? (violation.recommendation ?? 'No close match in your design system.')
          : null
    });
  }
  if (wcag.phase === 'done') {
    for (const [index, issue] of wcag.result.issues.entries()) {
      issues.push({
        key: `w-${issue.nodeId}-${index}`,
        category: 'accessibility',
        nodeId: issue.nodeId,
        title: issue.nodeName,
        // AGU-60: advisories meet AA - label them as best practice, not
        // as WCAG failures.
        chip: issue.advisory ? 'Best practice' : 'WCAG 2.2',
        chipTone: 'warn',
        detail: issue.measured
          ? issue.advisory
            ? `Measured ${issue.measured} - meets AA; best practice ≥ ${issue.required}.`
            : `Measured ${issue.measured} - needs ≥ ${issue.required}.`
          : null,
        recommendation: issue.fix
      });
    }
  }
  if (heuristic.phase === 'done') {
    for (const item of heuristic.evaluation.heuristics) {
      if (item.severity === 0) continue;
      issues.push({
        key: `h-${item.id}`,
        category: 'heuristic',
        title: `${item.id} · ${item.title}`,
        chip: SEVERITY_LABEL[item.severity] ?? 'Finding',
        chipTone: item.severity >= 3 ? 'bad' : 'warn',
        detail: item.finding ?? null,
        recommendation: item.recommendation ?? null
      });
    }
  }

  const visibleIssues = filter ? issues.filter((issue) => issue.category === filter) : issues;

  // AGU-53/AGU-59: the annotation line pairs what's wrong with a clearly
  // highlighted suggestion - "… — **Tip:** *Use spacing/4 (4)*".
  const remarkMessage = (issue: MergedIssue) => {
    const head = issue.detail ? `${issue.chip}: ${issue.detail}` : issue.chip;
    return issue.recommendation ? `${head} — **Tip:** *${issue.recommendation}*` : head;
  };
  const remarkItems = (list: MergedIssue[]) =>
    list.flatMap((issue) =>
      issue.nodeId ? [{ nodeId: issue.nodeId, message: remarkMessage(issue) }] : []
    );
  // AGU-62: a layer's annotation always carries ALL of its issues across
  // categories - annotating from one tab must not erase the other tab's
  // findings on the same node.
  const withNodeSiblings = (list: MergedIssue[]) => {
    const nodeIds = new Set(list.flatMap((issue) => (issue.nodeId ? [issue.nodeId] : [])));
    return issues.filter((issue) => issue.nodeId && nodeIds.has(issue.nodeId));
  };
  const drawableCount = remarkItems(visibleIssues).length;

  const locate = (issue: MergedIssue) => {
    if (issue.nodeId) send({ type: 'issue:locate', nodeId: issue.nodeId });
  };

  return (
    <div className="screen">
      <div className="intro">
        <h1 className="h1">Advanced Evaluation</h1>
        <p className="muted">
          Results for “{scan.frameName}”. AI-scored heuristics can vary between runs; the
          accessibility score covers the design-checkable subset of WCAG 2.2 AA. Click a score to
          filter its issues.
        </p>
      </div>

      <div className="score-chips">
        <button
          className={filter === 'consistency' ? 'score-chip on' : 'score-chip'}
          aria-pressed={filter === 'consistency'}
          onClick={() => toggleFilter('consistency')}
        >
          Consistency <b className={scoreBand(scan.result.score)}>{scan.result.score}%</b>
        </button>
        <button
          className={filter === 'accessibility' ? 'score-chip on' : 'score-chip'}
          aria-pressed={filter === 'accessibility'}
          onClick={() => toggleFilter('accessibility')}
        >
          Accessibility{' '}
          {wcag.phase === 'done' ? (
            <b className={scoreBand(wcag.result.score)}>{wcag.result.score}%</b>
          ) : (
            <b>-</b>
          )}
        </button>
        <button
          className={filter === 'heuristic' ? 'score-chip on' : 'score-chip'}
          aria-pressed={filter === 'heuristic'}
          onClick={() => toggleFilter('heuristic')}
        >
          Usability Heuristic{' '}
          {heuristic.phase === 'done' ? (
            <b className={scoreBand(heuristic.evaluation.uhs)}>{heuristic.evaluation.uhs}%</b>
          ) : (
            <b>Skipped</b>
          )}
        </button>
      </div>

      <p className="h2 center-text" role="status" aria-live="polite">
        {visibleIssues.length === 0
          ? filter
            ? `No ${ISSUE_CATEGORY_LABEL[filter]} issues detected`
            : 'No issues detected'
          : filter
            ? `${visibleIssues.length} ${ISSUE_CATEGORY_LABEL[filter]} issue${visibleIssues.length === 1 ? '' : 's'} detected`
            : `${visibleIssues.length} Issues Detected`}
      </p>

      {/* AGU-53/AGU-62: bulk annotations for the layer-bound findings in
          view (consistency + accessibility; heuristics are screen-level). */}
      {(filter === 'consistency' || filter === 'accessibility') && drawableCount > 0 && (
        <div className="remarks-bar">
          <button
            className="btn btn-mini"
            onClick={() =>
              send({ type: 'remarks:draw', items: remarkItems(withNodeSiblings(visibleIssues)) })
            }
          >
            Annotate all issues in Figma
          </button>
        </div>
      )}
      {props.remarksNotice && (
        <p
          className={props.remarksNotice.ok ? 'caption center-text' : 'alert alert-bad center-text'}
          role="status"
          aria-live="polite"
        >
          {props.remarksNotice.message}
        </p>
      )}

      {visibleIssues.length === 0 ? (
        <p className="alert alert-ok center-text">
          {filter
            ? `The ${ISSUE_CATEGORY_LABEL[filter]} check raised nothing on this screen.`
            : 'Every checked decision traces to your design system.'}
        </p>
      ) : (
        <ul className="issues scroll grow" aria-label="Detected issues">
          {visibleIssues.map((issue) => (
            <li
              className={issue.nodeId ? 'issue issue-link' : 'issue'}
              key={issue.key}
              role={issue.nodeId ? 'button' : undefined}
              tabIndex={issue.nodeId ? 0 : undefined}
              aria-label={issue.nodeId ? `Show ${issue.title} on the canvas` : undefined}
              onClick={() => locate(issue)}
              onKeyDown={(event) => {
                if (issue.nodeId && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  locate(issue);
                }
              }}
            >
              <div className="issue-head">
                <b>{issue.title}</b>
                <span className={`chip chip-${issue.chipTone}`}>{issue.chip}</span>
              </div>
              {issue.detail && <p className="issue-detail">{issue.detail}</p>}
              {issue.recommendation && <p className="issue-rec">{issue.recommendation}</p>}
              {issue.nodeId && (
                <button
                  className="btn btn-mini issue-draw"
                  onClick={(event) => {
                    event.stopPropagation();
                    send({ type: 'remarks:draw', items: remarkItems(withNodeSiblings([issue])) });
                  }}
                >
                  Annotate
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="actions">
        <button className="btn btn-primary" onClick={props.onSelectNew}>
          <ArrowLeftIcon size={18} />
          Select new screen
        </button>
      </div>
    </div>
  );
}

/** Settings: Figma PAT (AGU-39, moved from Source) + AI provider (FR-10). */
function Settings(props: { settings: SettingsState | null; test: TestState; onBack: () => void }) {
  const { settings, test } = props;
  const [provider, setProvider] = useState<ProviderId>(settings?.provider ?? 'anthropic');
  const [key, setKey] = useState('');
  const [reveal, setReveal] = useState(false);
  const [pat, setPat] = useState('');
  const [revealPat, setRevealPat] = useState(false);
  const [patSaved, setPatSaved] = useState(false);

  useEffect(() => {
    if (settings) setProvider(settings.provider);
  }, [settings]);

  const keyHint = PROVIDERS.find((p) => p.id === provider)?.keyHint ?? '';

  return (
    <div className="app settings">
      <header className="chrome chrome-plain">
        <button className="linklike back" onClick={props.onBack}>
          <ArrowLeftIcon size={18} />
          Back
        </button>
      </header>
      <main className="body screen">
        <div className="intro">
          <h1 className="h1">Settings</h1>
        </div>

        <section aria-label="Figma access">
          <div className="sec-head">
            <p className="h2">Figma personal access token</p>
            {settings?.maskedFigmaToken && (
              <span className="chip chip-ok" role="status">
                <CheckIcon size={14} />
                Saved · {settings.maskedFigmaToken}
              </span>
            )}
          </div>
          <p className="muted">
            Used to read your design system file on the Source step. Stored on this device only.
          </p>
          <div className="field">
            <div className="input">
              <input
                id="figma-pat"
                aria-label="Figma personal access token"
                type={revealPat ? 'text' : 'password'}
                placeholder={settings?.maskedFigmaToken ?? 'figd_…'}
                value={pat}
                onChange={(event) => {
                  setPat(event.target.value);
                  setPatSaved(false);
                }}
                autoComplete="off"
              />
              <button
                className="infield"
                aria-label={revealPat ? 'Hide token' : 'Show token'}
                aria-pressed={revealPat}
                onClick={() => setRevealPat((r) => !r)}
              >
                {revealPat ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>
            <p className="caption">
              Figma → Settings → Security → Personal access tokens (file read scope).
              {settings?.maskedFigmaToken && ` Saved: ${settings.maskedFigmaToken}`}
            </p>
          </div>
          <div className="row-gap">
            <button
              className="btn btn-primary btn-mini"
              disabled={pat.trim().length === 0}
              onClick={() => {
                send({ type: 'figma-token:save', token: pat.trim() });
                setPat('');
                setPatSaved(true);
              }}
            >
              Save token
            </button>
            {settings?.maskedFigmaToken && (
              <button
                className="btn btn-mini"
                onClick={() => {
                  setPatSaved(false);
                  send({ type: 'figma-token:clear' });
                }}
              >
                Clear token
              </button>
            )}
          </div>
          {patSaved && settings?.maskedFigmaToken && (
            <p className="alert alert-ok" role="status" aria-live="polite">
              <CheckIcon size={14} />
              Token saved - connect your file on the Source step.
            </p>
          )}
        </section>

        <section aria-label="AI provider">
          <div className="sec-head">
            <p className="h2">AI provider</p>
            {settings?.maskedKey && (
              <span className="chip chip-ok" role="status">
                <CheckIcon size={14} />
                Key saved · {settings.maskedKey}
              </span>
            )}
          </div>
          <p className="muted">
            Used for the heuristic evaluation. Your key is stored on this device only and sent only
            to the selected provider over HTTPS.
          </p>
          <div className="select" role="radiogroup" aria-label="AI provider">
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
                className="infield"
                aria-label={reveal ? 'Hide key' : 'Show key'}
                aria-pressed={reveal}
                onClick={() => setReveal((r) => !r)}
              >
                {reveal ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>
            {settings?.maskedKey && <p className="caption">Saved key: {settings.maskedKey}</p>}
          </div>
          <div className="row-gap">
            <button
              className="btn btn-primary btn-mini"
              disabled={test.phase === 'testing' || key.trim().length === 0}
              onClick={() => send({ type: 'settings:save-and-test', provider, key: key.trim() })}
            >
              {test.phase === 'testing' ? (
                <>
                  <LoaderCircleIcon className="spin" size={14} />
                  Testing…
                </>
              ) : (
                'Test connection'
              )}
            </button>
            {settings?.maskedKey && (
              <button className="btn btn-mini" onClick={() => send({ type: 'settings:clear' })}>
                Clear key
              </button>
            )}
          </div>
          {test.phase === 'done' && (
            <p className={test.ok ? 'alert alert-ok' : 'alert alert-bad'} role="status">
              {test.ok ? <CheckIcon size={14} /> : <CircleXIcon size={14} />}
              {test.message}
              {test.hint && <span className="hint"> {test.hint}</span>}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
