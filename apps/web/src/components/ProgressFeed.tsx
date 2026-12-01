import type { ProgressEvent } from '@trace/core';

function describeEvent(event: ProgressEvent): string {
  switch (event.type) {
    case 'entity-discovered':
      return `Discovered ${event.entity.type}: ${event.entity.value}`;
    case 'collector-started':
      return `${event.collectorName} started for ${event.entity.value}`;
    case 'collector-completed':
      return `${event.collectorName} completed`;
    case 'collector-failed':
      return `${event.collectorName} failed: ${event.message}`;
    case 'investigation-completed':
      return `Investigation ${event.status} — ${event.entityCount} entities, ${event.relationCount} relations`;
  }
}

function eventTone(event: ProgressEvent): string {
  if (event.type === 'collector-failed') {
    return 'text-rose-300';
  }
  if (event.type === 'investigation-completed') {
    return event.status === 'completed' ? 'text-emerald-300' : 'text-amber-300';
  }
  return 'text-slate-300';
}

interface ProgressFeedProps {
  readonly events: ProgressEvent[];
  readonly isInvestigating: boolean;
}

export function ProgressFeed({
  events,
  isInvestigating,
}: ProgressFeedProps): React.JSX.Element {
  return (
    <section className="panel progress-panel" aria-live="polite">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Run activity</p>
          <h2>Investigation progress</h2>
        </div>
        <span className={`status-pill ${isInvestigating ? 'is-live' : ''}`}>
          <span className="status-dot" />
          {isInvestigating ? 'Running' : 'Idle'}
        </span>
      </div>
      {events.length === 0 ? (
        <p className="muted-copy">
          Progress events will appear here when an investigation starts.
        </p>
      ) : (
        <ol className="progress-list">
          {events.map((event, index) => (
            <li
              className={`progress-item ${eventTone(event)}`}
              key={`${event.type}-${index}`}
            >
              <span className="progress-marker" />
              <span>{describeEvent(event)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
