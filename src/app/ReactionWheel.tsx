import { useEffect, useState } from 'react';
import { useRoomView, type RoomClient } from '../net/room';
import { REACTION_FACE, REACTIONS, type Reaction } from '../toys/reactions';
import { useReaction } from '../world/useRetroView';
import { useClientStore } from './clientStore';
import { movementEnabled } from './inputMode';
import { CENTRE, movePointer, pickAt } from './wheelPointer';
import { ReactionRing } from './ReactionRing';
import { useRetro } from './store';

/** Hold R on the island (T68): the mouse picks from the wheel while the camera holds still, and letting go shows it over your head. */
export function ReactionWheel({ room }: { room: RoomClient }) {
  const react = useRetro((s) => s.react);
  const emotes = useRetro((s) => s.extras?.emotes ?? false);
  const connected = useRoomView(room).status === 'open';
  const free = useClientStore((s) => movementEnabled(s.input) && !s.cameraAway);
  const ready = emotes && connected && free;
  /** From R going down until it comes up. The wheel itself goes as soon as something is picked. */
  const [held, setHeld] = useState(false);
  const [done, setDone] = useState(false);
  const [picked, setPicked] = useState<Reaction | null>(null);

  useEffect(() => {
    if (!ready) return;
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) setHeld(true);
    };
    window.addEventListener('keydown', down);
    return () => {
      window.removeEventListener('keydown', down);
      setHeld(false);
    };
  }, [ready]);

  useEffect(() => {
    if (!held) return;
    const off = new AbortController();
    let pointer = CENTRE;
    let sent = false;
    const finish = (reaction: Reaction | null) => {
      if (sent) return;
      sent = true;
      setDone(true);
      if (reaction) void react(reaction, 'head');
    };
    // The camera, a throw and a flag's confidence vote all listen for these too. After a pick the last two stay
    // taken until R is up, so a double click or a second number does nothing else.
    const take = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const listen = <K extends keyof WindowEventMap>(type: K, listener: (e: WindowEventMap[K]) => void) =>
      window.addEventListener(type, listener, { capture: true, signal: off.signal });
    listen('mousemove', (e) => {
      if (sent) return;
      take(e);
      pointer = movePointer(pointer, e.movementX, e.movementY);
      setPicked(pickAt(pointer));
    });
    listen('mousedown', take);
    listen('click', (e) => {
      take(e);
      finish(pickAt(pointer));
    });
    listen('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const numbered = REACTIONS.find((_, i) => e.code === `Digit${i + 1}` || e.code === `Numpad${i + 1}`);
      if (!numbered) return;
      take(e);
      finish(numbered);
    });
    listen('keyup', (e) => {
      if (e.code !== 'KeyR') return;
      finish(pickAt(pointer));
      setHeld(false);
    });
    listen('blur', (e) => {
      if (e.target !== window) return;
      finish(null);
      setHeld(false);
    });
    return () => {
      off.abort();
      setPicked(null);
      setDone(false);
    };
  }, [held, react]);

  return (
    <>
      {held && !done && ready && (
        <div className="reaction-wheel">
          <ReactionRing where="island" picked={picked} />
        </div>
      )}
      <ReactionEcho room={room} />
    </>
  );
}

/** In first person your own body is not drawn, so what the room showed everyone else over your head shows here. */
function ReactionEcho({ room }: { room: RoomClient }) {
  const { you } = useRoomView(room);
  const shown = useReaction(room, you);
  const firstPerson = useClientStore((s) => s.cameraMode === 'first');
  if (!firstPerson || !shown) return null;
  const { glyph, label } = REACTION_FACE[shown.reaction];
  return (
    <div className="reaction-echo" role="status" data-reaction-echo={shown.reaction}>
      You:{' '}
      <span role="img" aria-label={label}>
        {glyph}
      </span>
    </div>
  );
}
