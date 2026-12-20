import { useRetro } from '../app/store';
import type { Topic } from '../retro/types';
import { formatClock } from './clock';
import { useNow } from './Timer';

function useTopicClock(topic: Topic | null): { readonly clock: string; readonly over: boolean } {
  const now = useNow(topic !== null);
  const left = topic === null ? 0 : topic.endsAt - now;
  return { clock: formatClock(Math.abs(left)), over: left < 0 };
}

export function TopicBanner() {
  const topic = useRetro((s) => s.view.topic);
  const name = useRetro((s) => s.view.themes.find((t) => t.id === s.view.topic?.theme)?.name ?? '');
  // The facilitator's one timer is the command bar's, which shows the topic's timebox (spec rules.topicTimer).
  const facilitating = useRetro((s) => s.view.you.isFacilitator);
  const { clock, over } = useTopicClock(topic);
  if (topic === null) return null;
  return (
    <div className="topic-banner" data-topic data-topic-over={over} role="status">
      <span className="topic-label">Now discussing</span>
      <strong data-topic-theme>{name}</strong>
      {!facilitating && (
        <span className="topic-clock" role="timer">
          <span data-topic-remaining>{clock}</span> {over ? 'over time' : 'left'}
        </span>
      )}
    </div>
  );
}
