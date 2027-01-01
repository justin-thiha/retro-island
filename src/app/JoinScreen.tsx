import { useState, type FormEvent } from 'react';
import { FACILITATOR_LINK_ADVICE } from '../facilitator/copy';
import { cleanName, NAME_MAX, PALETTE, PALETTE_NAMES, type Colour } from '../net/protocol';
import { LIMITS, parseInitials } from '../retro/rules';
import type { Initials } from '../retro/types';
import { suggestInitials } from './initials';
import { InstallHint } from './InstallHint';
import { QualitySelect } from './QualitySelect';
import { useVisualViewport } from './useVisualViewport';
import './join.css';

export function JoinScreen({
  roomLink,
  facilitatorLink,
  openedFacilitatorLink = false,
  name: initialName,
  initials: initialInitials,
  free,
  error,
  onJoin,
}: {
  /** Null while the room is still being created. */
  roomLink: string | null;
  /** Shown only in the tab that created the room, where Join waits for the saved tick. */
  facilitatorLink: string | null;
  /** This browser holds a facilitator link it opened rather than created. */
  openedFacilitatorLink?: boolean;
  name: string;
  /** Initials the user already chose, kept across a refusal. Null: follow the name until the field is edited. */
  initials: Initials | null;
  /** The colours the room will accept, once it has said. Null when every colour is offered. */
  free: readonly Colour[] | null;
  error: string | null;
  /** Absent while there is no room to join yet. */
  onJoin?: (name: string, initials: Initials, colour: Colour) => void;
}) {
  useVisualViewport();
  const [name, setName] = useState(initialName);
  // null until the user types in the field; until then it follows the name.
  const [typedInitials, setTypedInitials] = useState<string | null>(initialInitials);
  // An error means the room refused a join, so the link was already ticked as saved.
  const [linkSaved, setLinkSaved] = useState(error !== null);
  const [picked, setPicked] = useState<Colour | null>(null);
  const cleaned = cleanName(name);
  const shownInitials = typedInitials ?? suggestInitials(name);
  const initials = parseInitials(shownInitials);
  const offered = (c: Colour) => free === null || free.includes(c);
  // `free` can arrive after a pick, from the check before joining.
  const colour = picked !== null && offered(picked) ? picked : (free?.[0] ?? PALETTE[0]);
  const canJoin = cleaned !== null && initials !== null && onJoin !== undefined && offered(colour) && (facilitatorLink === null || linkSaved);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canJoin) onJoin(cleaned, initials, colour);
  };

  return (
    <main className="join">
      <form className={facilitatorLink ? 'creating' : undefined} onSubmit={submit}>
        <h1>Join the island</h1>
        {openedFacilitatorLink && (
          <p className="hint" data-opened-facilitator-link>
            You opened a facilitator link. If you ran this retro with it before, you come back as the same player, with
            the same name and colour, unless someone else has used the link too.
          </p>
        )}
        <div className="join-who">
          <label>
            Your name
            <input type="text" value={name} maxLength={NAME_MAX} autoFocus required onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Your initials
            <input
              type="text"
              className="initials"
              data-join-initials
              value={shownInitials}
              maxLength={LIMITS.initialsMax + 2}
              autoComplete="off"
              aria-describedby="initials-hint"
              aria-invalid={shownInitials !== '' && initials === null}
              onChange={(e) => setTypedInitials(e.target.value)}
            />
            <span id="initials-hint" className="field-hint">
              {LIMITS.initialsMin} or {LIMITS.initialsMax} letters or digits. Shown on your cards only if the facilitator
              reveals authors.
            </span>
          </label>
          <fieldset>
            <legend>Your colour: {PALETTE_NAMES[colour]}</legend>
            <div className="swatches">
              {PALETTE.map((c) => (
                <input
                  key={c}
                  type="radio"
                  name="colour"
                  value={c}
                  aria-label={PALETTE_NAMES[c]}
                  title={offered(c) ? undefined : 'Taken'}
                  checked={c === colour}
                  disabled={!offered(c)}
                  style={{ background: c }}
                  onChange={() => setPicked(c)}
                />
              ))}
            </div>
            {PALETTE.some((c) => !offered(c)) && <p className="hint taken-hint">Faded colours are taken.</p>}
          </fieldset>
          <QualitySelect />
        </div>
        <div className="join-go">
          {facilitatorLink && <FacilitatorLink link={facilitatorLink} saved={linkSaved} onSaved={setLinkSaved} />}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={!canJoin}>
            Join
          </button>
          <InstallHint />
          {roomLink ? (
            <RoomLink link={roomLink} />
          ) : (
            !error && <p className="hint">Creating your room...</p>
          )}
        </div>
      </form>
    </main>
  );
}

/** Copies `text`; `copied` is true after a copy, false after a refusal, null before either. */
function useCopyLink(text: string) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return { copied, copy };
}

function RoomLink({ link }: { link: string }) {
  const { copied, copy } = useCopyLink(link);
  return (
    <div className="room-link">
      <p className="hint">Share this link with your team: {link}</p>
      <button type="button" className="secondary" data-copy-room-link onClick={copy}>
        Copy link
      </button>
      <p className="hint" aria-live="polite">
        {copied === true ? 'Copied.' : copied === false ? 'Copy failed. Select the link and copy it by hand.' : ''}
      </p>
    </div>
  );
}

function FacilitatorLink({ link, saved, onSaved }: { link: string; saved: boolean; onSaved: (saved: boolean) => void }) {
  const { copied, copy } = useCopyLink(link);
  return (
    <section className="fac-link" aria-labelledby="fac-link-title">
      <h2 id="fac-link-title">Your facilitator link</h2>
      <p>{FACILITATOR_LINK_ADVICE}</p>
      <code data-facilitator-link>{link}</code>
      <button type="button" onClick={copy}>
        Copy facilitator link
      </button>
      <p className="hint" aria-live="polite">
        {copied === true ? 'Copied.' : copied === false ? 'Copy failed. Select the link and copy it by hand.' : ''}
      </p>
      <label className="saved">
        <input type="checkbox" data-link-saved checked={saved} onChange={(e) => onSaved(e.target.checked)} />
        I have saved my facilitator link
      </label>
    </section>
  );
}
