import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Clock3, Database, Network } from 'lucide-react';
import type { CaseRecord } from '@trace/storage';
import { auditLogRepository, graphRepository } from '../lib/runtime.js';
import { Badge, Card } from './ui.js';

interface CaseCardProps {
  readonly caseRecord: CaseRecord;
  readonly onOpen: (caseRecord: CaseRecord) => void;
}

function relativeDate(timestamp: number): string {
  const elapsedDays = Math.floor((Date.now() - timestamp) / 86_400_000);
  if (elapsedDays <= 0) {
    return 'Updated today';
  }
  if (elapsedDays === 1) {
    return 'Updated yesterday';
  }
  return `Updated ${elapsedDays} days ago`;
}

export function CaseCard({
  caseRecord,
  onOpen,
}: CaseCardProps): React.JSX.Element {
  const summaryQuery = useQuery({
    queryKey: ['case-summary', caseRecord.id],
    queryFn: async () => {
      const [graph, auditEntries] = await Promise.all([
        graphRepository.get(caseRecord.id),
        auditLogRepository.listByCase(caseRecord.id),
      ]);
      const latestAudit = [...auditEntries].sort(
        (left, right) => right.occurredAt - left.occurredAt,
      )[0];
      return {
        entityCount: graph.entities.length,
        relationCount: graph.relations.length,
        status: latestAudit?.details.status ?? 'not-run',
      };
    },
  });
  const status = summaryQuery.data?.status;
  const statusLabel =
    status === 'completed'
      ? 'Completed'
      : status === 'partial'
        ? 'Partial'
        : 'Not run';

  return (
    <a
      className="case-card-link"
      href={`#case-${caseRecord.id}`}
      onClick={(event) => {
        event.preventDefault();
        onOpen(caseRecord);
      }}
    >
      <Card className="case-card">
        <div className="case-card-heading">
          <h3>{caseRecord.name}</h3>
          <ArrowUpRight aria-hidden="true" size={16} />
        </div>
        {summaryQuery.isError ? (
          <p className="case-card-error">Case summary is unavailable.</p>
        ) : summaryQuery.isPending ? (
          <span
            aria-label="Loading case status"
            className="case-summary-skeleton"
            role="status"
          />
        ) : (
          <Badge
            variant={
              status === 'completed'
                ? 'done'
                : status === 'partial'
                  ? 'partial'
                  : 'queued'
            }
          >
            <span className={`state-dot state-dot--${status ?? 'not-run'}`} />
            {statusLabel}
          </Badge>
        )}
        {summaryQuery.data ? (
          <div className="case-card-counts">
            <span>
              <Database aria-hidden="true" size={14} />
              {summaryQuery.data.entityCount} entities
            </span>
            <span>
              <Network aria-hidden="true" size={14} />
              {summaryQuery.data.relationCount} relations
            </span>
          </div>
        ) : null}
        <div className="case-card-updated">
          <Clock3 aria-hidden="true" size={13} />
          {relativeDate(caseRecord.updatedAt)}
        </div>
      </Card>
    </a>
  );
}
