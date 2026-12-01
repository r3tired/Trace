import { Activity, Check, Circle, LoaderCircle, X } from 'lucide-react';
import type { ProgressEvent } from '@trace/core';
import { Badge, Card } from './ui.js';

const SOURCES = [
  { id: 'dns-over-https', label: 'DNS' },
  { id: 'rdap', label: 'RDAP' },
  { id: 'crt.sh', label: 'crt.sh' },
] as const;

type SourceStatus = 'done' | 'running' | 'failed' | 'queued';

function sourceStatus(
  collectorName: string,
  events: readonly ProgressEvent[],
): SourceStatus {
  let status: SourceStatus = 'queued';
  for (const event of events) {
    if (
      event.type === 'collector-started' ||
      event.type === 'collector-completed' ||
      event.type === 'collector-failed'
    ) {
      if (event.collectorName !== collectorName) {
        continue;
      }
      status =
        event.type === 'collector-started'
          ? 'running'
          : event.type === 'collector-completed'
            ? 'done'
            : 'failed';
    }
  }
  return status;
}

function statusIcon(status: SourceStatus): React.JSX.Element {
  switch (status) {
    case 'done':
      return <Check aria-hidden="true" size={12} />;
    case 'running':
      return (
        <LoaderCircle aria-hidden="true" className="source-spinner" size={12} />
      );
    case 'failed':
      return <X aria-hidden="true" size={12} />;
    case 'queued':
      return <Circle aria-hidden="true" size={10} />;
  }
}

interface ProgressFeedProps {
  readonly events: ProgressEvent[];
  readonly isInvestigating: boolean;
  readonly target: string;
}

export function ProgressFeed({
  events,
  isInvestigating,
  target,
}: ProgressFeedProps): React.JSX.Element {
  const statuses = SOURCES.map((source) => ({
    ...source,
    status: sourceStatus(source.id, events),
  }));
  const processed = statuses.filter(
    ({ status }) => status === 'done' || status === 'failed',
  ).length;
  const percentage = Math.round((processed / SOURCES.length) * 100);
  const observedDepth = events.reduce(
    (maximum, event) =>
      event.type === 'investigation-completed'
        ? maximum
        : Math.max(maximum, event.depth),
    0,
  );
  const hasObservedDepth = events.some(
    (event) => event.type !== 'investigation-completed',
  );

  return (
    <Card className="progress-card">
      <div className="progress-card-header">
        <div className="progress-target">
          <span className="progress-icon">
            <Activity aria-hidden="true" size={17} />
          </span>
          <div className="progress-copy">
            <span className="muted-label">
              {isInvestigating ? 'Investigating' : 'Latest investigation'}
            </span>
            <strong className="mono-text">
              {target || 'No target selected'}
            </strong>
          </div>
        </div>
        <Badge variant={isInvestigating ? 'running' : 'default'}>
          <span
            className={`state-dot ${
              isInvestigating ? 'state-dot--running' : 'state-dot--queued'
            }`}
          />
          {isInvestigating ? 'Running' : 'Passive mode'}
        </Badge>
      </div>
      <div aria-live="polite" className="progress-meta">
        <span className="mono-text">
          {processed}/{SOURCES.length} sources · depth{' '}
          {hasObservedDepth ? observedDepth : '—'}
        </span>
        <span>
          {events.length === 0
            ? 'No source activity yet'
            : 'Source activity recorded'}
        </span>
      </div>
      <div
        aria-label={`${percentage}% of sources processed`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={percentage}
        className={`progress-track ${
          isInvestigating ? 'progress-track--running' : ''
        }`}
        role="progressbar"
      >
        <span style={{ width: `${percentage}%` }} />
      </div>
      <div className="source-status-list">
        {statuses.map((source) => (
          <Badge
            className={`source-status source-status--${source.status}`}
            key={source.id}
            variant={
              source.status === 'done'
                ? 'done'
                : source.status === 'running'
                  ? 'running'
                  : source.status === 'failed'
                    ? 'failed'
                    : 'queued'
            }
          >
            <span className="source-status-icon" key={source.status}>
              {statusIcon(source.status)}
            </span>
            {source.label}
            <span className="source-status-label">{source.status}</span>
          </Badge>
        ))}
      </div>
    </Card>
  );
}
