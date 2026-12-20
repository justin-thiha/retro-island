import { useState, type FormEvent } from 'react';
import { cleanName, NAME_MAX, PALETTE, PALETTE_NAMES, type Colour } from '../net/protocol';
import { LIMITS, parseInitials } from '../retro/rules';
import type { Initials } from '../retro/types';
import { suggestInitials } from './initials';
import './join.css';

export function JoinScreen({
  roomLink,
  facilitatorLink,
  name: initialName,
  initials: initialInitials,
  free,
  error,
  onJoin,
}: {
  /** Null while the room is still being created. */
  roomLink: string | null;
  /** Shown only on the load that created the room. */
  facilitatorLink: string | null;
  name: string;
  /** Initials the user already chose, kept across a refusal. Null: follow the name until the field is edited. */
  initials: Initials | null;
  /** After a colour clash: the only colours the room will accept. Null when every colour is offered. */
  free: readonly Colour[] | null;
  error: string | null;
  /** Absent while there is no room to join yet. */
  onJoin?: (name: string, initials: Initials, colour: Colour) => void;
}) {
  const [name, setName] = useState(initialName);
  // null until the user types in the field; until then it follows the name.
  const [typedInitials, setTypedInitials] = useState<string | null>(initialInitials);
  const [colour, setColour] = useState<Colour>(free?.[0] ?? PALETTE[0]);
  const cleaned = cleanName(name);
  const shownInitials = typedInitials ?? suggestInitials(name);
  const initials = parseInitials(shownInitials);
  const offered = (c: Colour) => free === null || free.includes(c);
  const canJoin = cleaned !== null && initials !== null && onJoin !== undefined && offered(colour);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canJoin) onJoin(cleaned, initials, colour);
  };

  return (
    <main className="join">
      <form onSubmit={submit}>
        <h1>Join the island</h1>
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
                checked={c === colour}
                disabled={!offered(c)}
                style={{ background: c }}
                onChange={() => setColour(c)}
              />
            ))}
          </div>
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={!canJoin}>
          Join
        </button>
        {roomLink ? (
          <RoomLink link={roomLink} />
        ) : (
          !error && <p className="hint">Creating your room...</p>
        )}
        {facilitatorLink && <FacilitatorLink link={facilitatorLink} />}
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

function FacilitatorLink({ link }: { link: string }) {
  const { copied, copy } = useCopyLink(link);
  return (
    <section className="fac-link" aria-labelledby="fac-link-title">
      <h2 id="fac-link-title">Your facilitator link</h2>
      <p>
        Keep this private. It is the only way back to the facilitator controls from another browser, and only this browser
        can show it again (under Invite in setup). Anyone who opens it can run the retro.
      </p>
      <code data-facilitator-link>{link}</code>
      <button type="button" onClick={copy}>
        Copy facilitator link
      </button>
      <p className="hint" aria-live="polite">
        {copied === true ? 'Copied.' : copied === false ? 'Copy failed. Select the link and copy it by hand.' : ''}
      </p>
    </section>
  );
}
