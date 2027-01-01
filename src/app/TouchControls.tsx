import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { SCORES } from '../retro/types';
import { useClientStore } from './clientStore';
import { act, holdJump, holdStick, releaseTouch } from './gameInput';
import { movementEnabled } from './inputMode';
import type { Pill } from './pill';
import { useRetro } from './store';
import { TapButton } from './TapButton';
import { CONFIDENCE_GAP, JOYSTICK, LOOK, lookDelta, PILL_MAX_WIDTH, pinchRatio, placeOf, placeStyle, STILL_STICK, stickFrom, type Orientation, type TouchControl, type Vec2 } from './touch';
import { usePill } from './usePill';
import './touch.css';

const GLYPHS = {
  jump: <path d="M12 17V4M6 10l6-6 6 6M5 21h14" />,
  interact: <path d="M9 12V5a1.8 1.8 0 0 1 3.6 0v6l5 1.2c1.3.3 2 1.3 1.8 2.6L18.6 21H10.5L5.8 14.8c-1-1.5 1-3 2.2-1.8z" />,
  'take-pebble': (
    <>
      <ellipse cx="12" cy="14" rx="8.5" ry="6" />
      <path d="M9 14h6M12 7V2" />
      <path d="M9 4.5L12 1.8l3 2.7" />
    </>
  ),
  grab: <path d="M6 12V8.5a1.7 1.7 0 0 1 3.4 0V7a1.7 1.7 0 0 1 3.4 0v1a1.7 1.7 0 0 1 3.4 0v1.5a1.6 1.6 0 0 1 3 .5v4c0 4-2.5 7-6.5 7S6 18 6 15z" />,
  throw: (
    <>
      <circle cx="7" cy="17" r="4" />
      <path d="M11 11C13 7 16 5 20 5M16 2.5L20.5 5L18 9.5" />
    </>
  ),
  view: (
    <>
      <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  help: <path d="M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.1-1.5 2.3M12 19v.1" />,
} satisfies Partial<Record<TouchControl, ReactNode>>;

const Glyph = ({ of }: { of: keyof typeof GLYPHS }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {GLYPHS[of]}
  </svg>
);

const sideways = globalThis.matchMedia?.('(orientation: landscape)');
const onTurn = (changed: () => void) => {
  sideways?.addEventListener('change', changed);
  return () => sideways?.removeEventListener('change', changed);
};
const useOrientation = (): Orientation => useSyncExternalStore(onTurn, () => (sideways?.matches ? 'landscape' : 'portrait'));

const stopFollowing = () => useClientStore.getState().setFollowing(false);

/** The island by touch (T116), laid out by art/phone/phone.json. Each finger owns one thing until it lifts: the joystick, the view or a button. */
export function TouchControls({ canvas }: { canvas: HTMLCanvasElement | null }) {
  const playing = useClientStore((s) => movementEnabled(s.input));
  return playing && canvas ? <Controls canvas={canvas} /> : null;
}

function Controls({ canvas }: { canvas: HTMLCanvasElement }) {
  const orientation = useOrientation();
  const { pill, offer } = usePill();
  const grabbing = useRetro((s) => s.extras !== null && (s.extras.grab || s.extras.throwables || s.extras.throwPlayers));
  const holding = useClientStore((s) => s.carry === 'carrying' || s.grabHint?.at === 'held');
  useLook(canvas);

  useEffect(() => {
    window.addEventListener('blur', releaseTouch);
    return () => {
      window.removeEventListener('blur', releaseTouch);
      releaseTouch();
    };
  }, []);

  const place = (id: TouchControl): CSSProperties => {
    const { size } = placeOf(orientation, id);
    return { ...placeStyle(placeOf(orientation, id)), width: size, height: size };
  };
  const mine = offer.spot?.at === 'flag' && offer.view.confidence.kind === 'open' ? offer.view.confidence.mine[offer.spot.action] : undefined;
  const { sayConfidence, takePebble } = offer;

  return (
    <div className="touch-controls" data-touch-controls={orientation}>
      <Joystick style={place('joystick')} />
      <TapButton
        className="touch-ctl"
        style={place('jump')}
        aria-label="Jump"
        data-touch="jump"
        onHold={holdJump}
        onTap={() => {
          stopFollowing();
          act({ type: 'jump' });
        }}
      >
        <Glyph of="jump" />
      </TapButton>
      {takePebble && (
        <TapButton className="touch-ctl" style={place('take-pebble')} aria-label="Take a pebble back" data-touch="take-pebble" onTap={takePebble}>
          <Glyph of="take-pebble" />
        </TapButton>
      )}
      {grabbing && (
        <TapButton className="touch-ctl" style={place('grab')} aria-label={holding ? 'Put down' : 'Grab'} data-touch="grab" onTap={() => act({ type: 'grab' })}>
          <Glyph of="grab" />
        </TapButton>
      )}
      {holding && (
        <TapButton className="touch-ctl" style={place('throw')} aria-label="Throw" data-touch="throw" onTap={() => act({ type: 'throw' })}>
          <Glyph of="throw" />
        </TapButton>
      )}
      {pill && <InteractPill pill={pill} orientation={orientation} onTap={offer.interact} />}
      {(pill?.line === 'flag' || pill?.line === 'flagGiven') && sayConfidence && (
        <div className="touch-row" style={{ ...placeStyle(placeOf(orientation, 'confidence')), gap: CONFIDENCE_GAP }} role="group" aria-label="How sure are you?">
          {SCORES.map((score) => (
            <TapButton
              key={score}
              className="touch-ctl square"
              style={{ width: placeOf(orientation, 'confidence').size, height: placeOf(orientation, 'confidence').size }}
              aria-label={`${score} of 5`}
              aria-pressed={mine === score}
              data-touch-score={score}
              onTap={() => sayConfidence(score)}
            >
              {score}
            </TapButton>
          ))}
        </div>
      )}
      <TapButton
        className="touch-ctl square"
        style={place('view')}
        aria-label="Switch view"
        data-touch="view"
        onTap={() => {
          stopFollowing();
          useClientStore.getState().toggleCamera();
        }}
      >
        <Glyph of="view" />
      </TapButton>
      <TapButton
        className="touch-ctl square"
        style={place('help')}
        aria-label="Help"
        aria-haspopup="dialog"
        data-touch="help"
        onTap={() => useClientStore.getState().dispatchInput({ type: 'helpOpened' })}
      >
        <Glyph of="help" />
      </TapButton>
    </div>
  );
}

function InteractPill({ pill, orientation, onTap }: { pill: Pill; orientation: Orientation; onTap: (() => void) | null }) {
  const at = placeOf(orientation, 'interact');
  const style = { ...placeStyle(at), height: at.size, maxWidth: PILL_MAX_WIDTH };
  if (!pill.acts || !onTap) {
    return (
      <div className="touch-ctl pill quiet" style={style} role="status" data-touch-pill={pill.line}>
        <span>{pill.text}</span>
      </div>
    );
  }
  return (
    <TapButton
      className="touch-ctl pill"
      style={style}
      data-touch="interact"
      data-touch-pill={pill.line}
      onTap={() => {
        // First, so the hand taps on what it was aimed at.
        act({ type: 'interact' });
        onTap();
      }}
    >
      <Glyph of="interact" />
      <span>{pill.text}</span>
    </TapButton>
  );
}

function Joystick({ style }: { style: CSSProperties }) {
  const finger = useRef<number | null>(null);
  const [stick, setStick] = useState(STILL_STICK);
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== finger.current) return;
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const next = stickFrom({ x: left + width / 2, y: top + height / 2 }, { x: e.clientX, y: e.clientY }, JOYSTICK.radius, JOYSTICK.deadZone, JOYSTICK.runAt);
    holdStick(next);
    setStick(next);
    if (next !== STILL_STICK) stopFollowing();
  };
  const lift = (e: ReactPointerEvent) => {
    if (e.pointerId !== finger.current) return;
    finger.current = null;
    holdStick(STILL_STICK);
    setStick(STILL_STICK);
  };
  return (
    <div
      className="touch-stick"
      style={style}
      data-touch="joystick"
      data-run={stick.run || undefined}
      onPointerDown={(e) => {
        if (finger.current !== null) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={lift}
      onPointerCancel={lift}
    >
      <u style={{ width: `${JOYSTICK.runAt * 100}%`, height: `${JOYSTICK.runAt * 100}%` }} />
      <i style={{ transform: `translate(${stick.x * JOYSTICK.radius}px, ${stick.y * JOYSTICK.radius}px)` }} />
    </div>
  );
}

/** A finger on the world turns the view. A second one pinches, in third person only. */
function useLook(canvas: HTMLCanvasElement): void {
  useEffect(() => {
    const fingers = new Map<number, Vec2>();
    const pair = () => [...fingers.values()].slice(0, 2) as unknown as readonly [Vec2, Vec2];
    const down = (e: PointerEvent) => {
      // A mouse on a touch device locks the pointer as it does on a laptop.
      if (e.pointerType === 'mouse' || fingers.size === 2) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const move = (e: PointerEvent) => {
      const prev = fingers.get(e.pointerId);
      if (!prev) return;
      const at = { x: e.clientX, y: e.clientY };
      const pinching = fingers.size === 2 && useClientStore.getState().cameraMode === 'orbit';
      const before = pinching ? pair() : null;
      const leads = fingers.keys().next().value === e.pointerId;
      fingers.set(e.pointerId, at);
      if (before) act({ type: 'zoom', ratio: pinchRatio(before, pair()) });
      else if (leads) {
        const { x, y } = lookDelta(prev, at, LOOK.sensitivity);
        act({ type: 'look', dx: x, dy: y });
      }
    };
    const up = (e: PointerEvent) => void fingers.delete(e.pointerId);
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    };
  }, [canvas]);
}
