import { useRetro } from '../app/store';
import { useRunsRoom } from '../app/useRunsRoom';
import type { Topic } from '../retro/types';
import { readClock } from './clock';
import { Reactions } from './Reactions';
import { useNow } from './Timer';

function useTopicClock(topic: Topic | null): ReturnType<typeof readClock> {
  const now = useNow(topic !== null);
  return readClock(topic === null ? 0 : topic.endsAt - now);
}

export function TopicBanner() {
  const topic = useRetro((s) => s.view.topic);
  const name = useRetro((s) => s.view.themes.find((t) => t.id === s.view.topic?.theme)?.name ?? '');
  // The facilitator's one timer is the command bar's, which shows the topic's timebox (spec rules.topicTimer).
  const runsRoom = useRunsRoom();
  const note = useRetro((s) => (s.view.topic === null ? undefined : s.view.topicNotes[s.view.topic.theme]));
  const { time, over } = useTopicClock(topic);
  if (topic === null) return null;
  return (
    <>
      <div className="topic-banner" data-topic data-topic-over={over}>
        <span className="topic-status" role="status">
          <span className="topic-label">Now discussing</span>
          <strong data-topic-theme>{name}</strong>
        </span>
        {!runsRoom && (
          <span className="topic-clock" role="timer">
            <span data-topic-remaining>{time}</span> {over ? 'over time' : 'left'}
          </span>
        )}
        <Reactions />
        <HandButton />
      </div>
      {note && (
        <p className="topic-note" data-topic-note>
          {note}
        </p>
      )}
    </>
  );
}

/**
 * Your own hand during a topic (T69): Raise hand, or Lower hand once it is up. Hidden while the
 * facilitator has the raiseHand extra off. It shows no queue, so nothing here sits beside a card.
 */
function HandButton() {
  const on = useRetro((s) => s.extras?.raiseHand ?? false);
  const up = useRetro((s) => s.view.hands.includes(s.view.you.id));
  const you = useRetro((s) => s.view.you.id);
  const dispatch = useRetro((s) => s.dispatch);
  if (!on) return null;
  return (
    <button
      type="button"
      className="btn topic-hand"
      aria-pressed={up}
      data-raise-hand={up ? 'up' : 'down'}
      onClick={() => void dispatch(up ? { type: 'hand/lower', player: you } : { type: 'hand/raise' })}
    >
      {up ? 'Lower hand' : 'Raise hand'}
    </button>
  );
}
