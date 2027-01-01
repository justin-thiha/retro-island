import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useClientStore } from '../../app/clientStore';
import { useRetro } from '../../app/store';
import { columnStyle } from '../columnStyle';
import { FORMAT_IDS, formatOf, FORMATS } from '../../retro/formats';
import { shuffleIcebreaker } from '../../retro/icebreakers';
import { PLAN_PRESETS, PRESET_LENGTHS, presetOf, validRules } from '../../retro/plan';
import { formatPrevious, parseHealth, parsePrevious, samePrevious } from '../../retro/previous';
import type { PlayerView } from '../../retro/project';
import { can, LIMITS } from '../../retro/rules';
import { OPEN_PHASES, type VoteRules } from '../../retro/types';
import { cycle } from '../focus';
import { PHASE_INFO } from '../phases';
import { pasteError } from '../pasteErrors';
import { draftStatements, healthDraft, type HealthDraft, HealthHistory, healthOpen, HealthPicker, sameStatements } from '../health/HealthSetup';
import { ExtrasToggles } from '../../facilitator/ExtrasToggles';
import { EXTRAS_COPY } from '../../facilitator/copy';
import { ElsewhereLine } from '../../facilitator/ElsewhereLine';
import { fill, SETUP_COPY as C } from './copy';
import { withRule, type RuleDraft } from './ruleDraft';
import './setup.css';

export interface SetupLinks {
  readonly player: string;
  /** Null when this browser holds no facilitator token for the room. */
  readonly facilitator: string | null;
}

const RULE_KEYS = ['pebbles', 'maxOnOneTheme', 'topics', 'topicMinutes'] as const satisfies readonly (keyof VoteRules)[];

const ruleDraft = (r: VoteRules): RuleDraft => ({
  pebbles: String(r.pebbles),
  maxOnOneTheme: String(r.maxOnOneTheme),
  topics: String(r.topics),
  topicMinutes: String(r.topicMinutes),
});

/** The draft as rules, or null when a field is not a whole number in range. */
function parseRules(d: RuleDraft): VoteRules | null {
  const r = {
    pebbles: Number(d.pebbles),
    maxOnOneTheme: Number(d.maxOnOneTheme),
    topics: Number(d.topics),
    topicMinutes: Number(d.topicMinutes),
  };
  return RULE_KEYS.every((k) => d[k].trim() !== '') && validRules(r) ? r : null;
}

const sameRules = (a: VoteRules, b: VoteRules) => RULE_KEYS.every((k) => a[k] === b[k]);

/**
 * The facilitator's setup (D16): the format, purpose, icebreaker and health check, last retro's actions, the
 * agenda's minutes and the vote rules, the room's extras, then the invite. Every step is optional.
 * Opens on the load that created the room and from Edit setup. It mounts only while
 * open, so each opening starts from the room's current values. Shows room totals only.
 */
export function Setup({ links }: { links: SetupLinks }) {
  const open = useClientStore((s) => s.setupOpen);
  const facilitating = useRetro((s) => s.view.you.isFacilitator);
  const phone = useClientStore((s) => s.phone);
  // Losing the role closes setup, or the HUD and command bar stay hidden behind a screen that no
  // longer draws. Only on losing it: the creating load opens setup before its claim lands.
  const wasFacilitating = useRef(facilitating);
  useEffect(() => {
    if (wasFacilitating.current && !facilitating) useClientStore.getState().setSetupOpen(false);
    wasFacilitating.current = facilitating;
  }, [facilitating]);
  if (!open || !facilitating) return null;
  return phone ? <PhoneSetup link={links.facilitator} /> : <SetupScreen links={links} />;
}

/**
 * Setup owns the keyboard while it is up: the avatar, the station keys and the board's
 * Tab and Escape stand down (input mode setup), and Tab moves only through setup.
 */
function useModal(root: RefObject<HTMLElement | null>, dialog: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const input = useClientStore.getState();
    input.dispatchInput({ type: 'setupOpened' });
    dialog.current?.focus();
    const down = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Tab' || !root.current) return;
      e.preventDefault();
      cycle([root.current], e.shiftKey);
    };
    window.addEventListener('keydown', down);
    return () => {
      window.removeEventListener('keydown', down);
      useClientStore.getState().dispatchInput({ type: 'setupClosed' });
    };
  }, []);
}

/** Setup on a phone: where to set the retro up instead, and the way on. */
function PhoneSetup({ link }: { link: string | null }) {
  const root = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLElement>(null);
  useModal(root, dialog);
  const toBoard = () => {
    const { dispatchInput, openBoard, setSetupOpen } = useClientStore.getState();
    dispatchInput({ type: 'setupClosed' });
    openBoard('phase');
    setSetupOpen(false);
  };
  return (
    <div ref={root} className="setup-screen" data-setup="phone">
      <div className="setup-scrim" />
      <section ref={dialog} tabIndex={-1} className="setup setup-phone chip" role="dialog" aria-modal="true" aria-label={C.heading}>
        <h2 className="setup-title">{C.heading}</h2>
        <ElsewhereLine link={link} />
        <button type="button" className="btn primary" data-setup-action="open" onClick={toBoard}>
          {C.toBoard}
        </button>
      </section>
    </div>
  );
}

function SetupScreen({ links }: { links: SetupLinks }) {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const root = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const [purpose, setPurpose] = useState(view.purpose);
  const [icebreaker, setIcebreaker] = useState(view.icebreaker);
  const [paste, setPaste] = useState(() => formatPrevious(view.previous));
  const [replacing, setReplacing] = useState<number | null>(null);
  const [rules, setRules] = useState(() => ruleDraft(view.rules));
  // Null until this page edits the statements, so a check someone else set shows here and is never sent back as it was.
  const [healthEdit, setHealthEdit] = useState<HealthDraft | null>(null);
  const health = healthEdit ?? healthDraft(view);
  const lastHealth = useClientStore((s) => s.lastHealth);
  const body = useRef<HTMLDivElement>(null);
  // The panel scrolls on a short window, and each step starts at its title.
  useLayoutEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [step]);
  const present = view.players.filter((p) => p.present).length;

  useModal(root, dialog);

  const parsed = useMemo(() => parsePrevious(paste), [paste]);
  // Measured against the signposts that are up now, so a list this setup already put up is not a change.
  const pasteChanged = parsed.ok && !samePrevious(parsed.value, view.previous);
  const previousOpen = can(view, 'previous/set').ok;
  // The room's own phase and lock (a pebble down or voting closed), carried by the view.
  const rulesOpen = view.you.isFacilitator && view.rulesOpen;
  // An invalid draft holds the step, so an edit is never silently dropped.
  const statements = draftStatements(health);
  const invalid = (step === 2 && rulesOpen && parseRules(rules) === null) || (step === 0 && healthOpen(view) && statements === null);

  const commitText = () => {
    if (!can(view, 'room/purpose').ok) return;
    if (purpose.trim() !== view.purpose) void dispatch({ type: 'room/purpose', text: purpose });
    if (icebreaker.trim() !== view.icebreaker) void dispatch({ type: 'room/icebreaker', text: icebreaker });
  };
  const commitRules = () => {
    const r = parseRules(rules);
    if (r !== null && !sameRules(r, view.rules) && rulesOpen) void dispatch({ type: 'rules/set', rules: r });
  };
  const commitHealth = () => {
    if (healthEdit !== null && statements !== null && !sameStatements(statements, view) && healthOpen(view)) void dispatch({ type: 'health/set', statements });
    setHealthEdit(null);
  };
  const changePaste = (text: string) => {
    setPaste(text);
    const last = parseHealth(text);
    // Reopened, the box holds the actions alone, so editing them keeps the totals. Emptying it drops them.
    if (last !== null || text.trim() === '') useClientStore.getState().setLastHealth(last);
  };
  const putUpPrevious = () => {
    if (parsed.ok) void dispatch({ type: 'previous/set', items: parsed.value });
  };

  /** Leaves the current step for `to` (a step, or null to open the island), saving what it holds. A replace waits for its confirm. */
  const go = (to: number | null) => {
    if (invalid) return;
    if (step === 0) {
      commitText();
      commitHealth();
    }
    if (step === 2) commitRules();
    // A paste with errors is kept as typed, not put up; its step shows why.
    if (step === 1 && previousOpen && pasteChanged) {
      if (view.previous.length > 0) {
        setReplacing(to ?? -1);
        return;
      }
      putUpPrevious();
    }
    move(to);
  };
  const move = (to: number | null) => {
    setReplacing(null);
    if (to === null || to < 0) useClientStore.getState().setSetupOpen(false);
    else setStep(to);
  };

  const last = step === C.steps.length - 1;
  const blocked = (step === 1 && previousOpen && !parsed.ok) || invalid;

  return (
    <div ref={root} className="setup-screen" data-setup={step}>
      <div className="setup-waiting chip" data-setup-waiting={present}>
        {fill(C.waiting, { present })}
      </div>
      <div className="setup-scrim" />
      <section ref={dialog} tabIndex={-1} className="setup chip" role="dialog" aria-modal="true" aria-label={C.heading}>
        <nav>
          <h2>{C.heading}</h2>
          {C.steps.map((label, i) => (
            <button key={label} type="button" aria-current={i === step ? 'step' : 'false'} data-setup-nav={i} disabled={invalid && i !== step} onClick={() => i !== step && go(i)}>
              <span className={`setup-tick ${i < step ? 'on' : ''}`}>{i < step ? '✓' : i + 1}</span>
              {label}
            </button>
          ))}
          <p className="setup-eyebrow setup-foot-note">{C.foot}</p>
        </nav>
        <div ref={body} className="setup-body">
          <h3 className="setup-title">{C.steps[step]}</h3>
          {step === 0 && (
            <>
              <FormatPicker view={view} />
              <PurposeStep purpose={purpose} icebreaker={icebreaker} onPurpose={setPurpose} onIcebreaker={setIcebreaker} onBlur={commitText} />
              <HealthPicker view={view} draft={health} onDraft={setHealthEdit} />
            </>
          )}
          {step === 1 && (
            <>
              <PreviousStep paste={paste} onPaste={changePaste} parsed={parsed} open={previousOpen} />
              {lastHealth !== null && lastHealth.length > 0 && <HealthHistory view={view} last={lastHealth} />}
            </>
          )}
          {step === 2 && <AgendaStep view={view} rules={rules} rulesOpen={rulesOpen} onRules={setRules} onBlur={commitRules} />}
          {step === 3 && <ExtrasStep />}
          {step === 4 && <InviteStep links={links} />}
          {replacing !== null && (
            <div className="setup-confirm" role="alertdialog" data-setup-confirm="replaceSignposts">
              <p>{fill(C.replaceSignposts.text, { count: view.previous.length })}</p>
              <div className="setup-row">
                <button
                  type="button"
                  className="btn primary"
                  data-setup-action="replace"
                  onClick={() => {
                    putUpPrevious();
                    move(replacing);
                  }}
                >
                  {C.replaceSignposts.yes}
                </button>
                <button
                  type="button"
                  className="btn"
                  data-setup-action="keep"
                  onClick={() => {
                    setPaste(formatPrevious(view.previous));
                    move(replacing);
                  }}
                >
                  {C.replaceSignposts.no}
                </button>
              </div>
            </div>
          )}
          <div className="setup-foot">
            {step > 0 ? (
              <button type="button" className="btn ghost" data-setup-action="back" disabled={invalid} onClick={() => go(step - 1)}>
                {C.back}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className={replacing === null ? 'btn primary' : 'btn'}
              data-setup-action={last ? 'open' : 'next'}
              disabled={blocked}
              onClick={() => go(last ? null : step + 1)}
            >
              {last ? C.start : fill(C.next, { step: C.steps[step + 1] ?? '' })}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="setup-field">
      {label} {hint && <span className="setup-hint">{hint}</span>}
      {children}
    </label>
  );
}

/** Applies at once, like the agenda's presets. */
function FormatPicker({ view }: { view: PlayerView }) {
  const dispatch = useRetro((s) => s.dispatch);
  const open = view.formatOpen && can(view, 'format/set').ok;
  const labelId = useId();
  return (
    <div className="setup-formats" role="group" aria-labelledby={labelId} data-setup-formats={open ? 'open' : 'locked'}>
      <p className="setup-field" id={labelId}>
        <span>
          {C.format.label} <span className="setup-hint">{open ? C.format.hint : C.format.locked}</span>
        </span>
      </p>
      {FORMAT_IDS.map((id) => (
        <button key={id} type="button" aria-pressed={view.format.id === id} disabled={!open} data-setup-format={id} onClick={() => void dispatch({ type: 'format/set', format: id })}>
          {FORMATS[id].name}
          <span className="setup-format-columns">
            {FORMATS[id].columns.map((c) => (
              <span key={c.id} style={columnStyle(formatOf(id), c.id)}>
                {c.label}
              </span>
            ))}
          </span>
        </button>
      ))}
    </div>
  );
}

function PurposeStep(p: {
  purpose: string;
  icebreaker: string;
  onPurpose: (v: string) => void;
  onIcebreaker: (v: string) => void;
  onBlur: () => void;
}) {
  return (
    <>
      <Field label={C.purpose.label} hint={C.purpose.hint}>
        <input type="text" maxLength={LIMITS.longText} placeholder={C.purpose.placeholder} value={p.purpose} data-setup-field="purpose" onChange={(e) => p.onPurpose(e.target.value)} onBlur={p.onBlur} />
      </Field>
      <Field label={C.icebreaker.label} hint={C.icebreaker.hint}>
        <span className="setup-row setup-grow">
          <input type="text" maxLength={LIMITS.longText} value={p.icebreaker} data-setup-field="icebreaker" onChange={(e) => p.onIcebreaker(e.target.value)} onBlur={p.onBlur} />
          <button type="button" className="btn sm" data-setup-action="shuffle" onClick={() => p.onIcebreaker(shuffleIcebreaker(p.icebreaker, Math.random))}>
            {C.icebreaker.shuffle}
          </button>
        </span>
      </Field>
      <p className="setup-say">{C.purposeSay}</p>
    </>
  );
}

function PreviousStep({ paste, onPaste, parsed, open }: { paste: string; onPaste: (v: string) => void; parsed: ReturnType<typeof parsePrevious>; open: boolean }) {
  return (
    <>
      <Field label={C.previous.label} hint={C.previous.hint}>
        <textarea value={paste} placeholder={C.previous.placeholder} disabled={!open} data-setup-field="previous" onChange={(e) => onPaste(e.target.value)} />
      </Field>
      {!open ? (
        <p className="setup-say">{C.previous.closed}</p>
      ) : parsed.ok ? (
        <div className="setup-check" data-setup-count={parsed.value.length}>
          <span className={`setup-tick ${parsed.value.length > 0 ? 'on' : ''}`}>{parsed.value.length > 0 ? '✓' : ''}</span>
          <span>{fill(C.previous.count, { count: parsed.value.length })}</span>
        </div>
      ) : (
        <ul className="setup-errors">
          {parsed.error.map((e, i) => (
            <li key={i} data-setup-error={e.kind}>
              {pasteError(e)}
            </li>
          ))}
        </ul>
      )}
      <p className="setup-say">{C.previous.say}</p>
    </>
  );
}

function AgendaStep(p: { view: PlayerView; rules: RuleDraft; rulesOpen: boolean; onRules: (r: RuleDraft) => void; onBlur: () => void }) {
  const { view, rulesOpen } = p;
  const dispatch = useRetro((s) => s.dispatch);
  const minutes = view.plan.minutes;
  const preset = presetOf(minutes);
  const planOpen = can(view, 'agenda/set').ok;
  // Locked fields show the rules the room votes under, never an edit it will refuse.
  const rules = rulesOpen ? p.rules : ruleDraft(view.rules);
  const note = !rulesOpen ? 'locked' : parseRules(rules) !== null ? 'hint' : 'invalid';
  return (
    <>
      <p className="setup-eyebrow">{C.agenda.preset}</p>
      <div className="setup-seg" role="group" aria-label={C.agenda.preset}>
        {PRESET_LENGTHS.map((len) => (
          <button key={len} type="button" aria-pressed={preset === len} disabled={!planOpen} data-setup-preset={len} onClick={() => void dispatch({ type: 'agenda/set', minutes: PLAN_PRESETS[len] })}>
            {fill(C.agenda.presetLabel, { minutes: len })}
          </button>
        ))}
      </div>
      <div className="setup-timeline" data-setup-timeline={OPEN_PHASES.map((p) => minutes[p]).join(',')}>
        {OPEN_PHASES.map((p) => (
          <div key={p} style={{ flex: minutes[p] }} className={p === 'vote' ? 'vote' : undefined}>
            {PHASE_INFO[p].label.split(' ')[0]} {minutes[p]}m
          </div>
        ))}
      </div>
      <span className="setup-hint">{C.agenda.hint}</span>
      <p className="setup-eyebrow">{C.agenda.rules}</p>
      <div className="setup-rules">
        {RULE_KEYS.map((k) => (
          <label key={k} className="setup-field">
            {C.agenda.fields[k]}
            <input type="number" min={1} step={1} value={rules[k]} disabled={!rulesOpen} data-setup-field={k} onChange={(e) => p.onRules(withRule(rules, k, e.target.value))} onBlur={p.onBlur} />
          </label>
        ))}
      </div>
      <span className="setup-hint" data-setup-rules-note={note} role={note === 'invalid' ? 'alert' : undefined}>
        {note === 'locked' ? C.agenda.rulesLocked : note === 'hint' ? C.agenda.rulesHint : C.agenda.invalid}
      </span>
    </>
  );
}

function useCopy() {
  const [state, setState] = useState<{ which: string; ok: boolean } | null>(null);
  const copy = (which: string, text: string) =>
    navigator.clipboard.writeText(text).then(
      () => setState({ which, ok: true }),
      () => setState({ which, ok: false }),
    );
  const note = (which: string) => (state?.which === which ? (state.ok ? C.invite.copied : C.invite.copyFailed) : '');
  return { copy, note };
}

/** Switches apply to the room at once, so there is nothing to save on leaving the step. */
function ExtrasStep() {
  return (
    <>
      <ExtrasToggles />
      <span className="setup-hint">{EXTRAS_COPY.hint}</span>
    </>
  );
}

function InviteStep({ links }: { links: SetupLinks }) {
  const { copy, note } = useCopy();
  return (
    <>
      <div className="setup-linkbox">
        <b>{C.invite.player}</b>
        <code data-setup-player-link>{links.player}</code>
        <div className="setup-row">
          <button type="button" className="btn" data-setup-action="copy-player" onClick={() => void copy('player', links.player)}>
            {C.invite.copyPlayer}
          </button>
          <span className="setup-hint" aria-live="polite">
            {note('player')}
          </span>
        </div>
      </div>
      {links.facilitator !== null && (
        <div className="setup-linkbox">
          <b>{C.invite.facilitator}</b>
          <span>{C.invite.facilitatorNote}</span>
          <code data-setup-facilitator-link>{links.facilitator}</code>
          <div className="setup-row">
            <button type="button" className="btn" data-setup-action="copy-facilitator" onClick={() => void copy('facilitator', links.facilitator!)}>
              {C.invite.copy}
            </button>
            <a className="btn" href={`mailto:?subject=${encodeURIComponent(C.invite.emailSubject)}&body=${encodeURIComponent(links.facilitator)}`}>
              {C.invite.email}
            </a>
            <span className="setup-hint" aria-live="polite">
              {note('facilitator')}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
