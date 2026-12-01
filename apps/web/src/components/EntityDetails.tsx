import { Expand, Pin, Server } from 'lucide-react';
import type { EntityRecord, RelationRecord } from '@trace/storage';
import { entityTypeLabel, getEntityVisualType } from '../lib/entity-view.js';
import { Badge, Button, Card } from './ui.js';

interface EntityDetailsProps {
  readonly entity: EntityRecord | undefined;
  readonly relations: RelationRecord[];
  readonly entities: EntityRecord[];
  readonly onSelectEntity: (entityId: string) => void;
}

export function EntityDetails({
  entity,
  relations,
  entities,
  onSelectEntity,
}: EntityDetailsProps): React.JSX.Element {
  if (entity === undefined) {
    return (
      <Card className="details-panel details-empty">
        <p className="eyebrow">Selected entity</p>
        <div className="details-empty-content">
          <Server aria-hidden="true" size={25} strokeWidth={1.5} />
          <p>Select a node or table row to inspect its evidence.</p>
        </div>
      </Card>
    );
  }

  const visualType = getEntityVisualType(entity, relations);
  const connectedRelations = relations
    .filter(
      (relation) => relation.from === entity.id || relation.to === entity.id,
    )
    .map((relation) => {
      const otherId = relation.from === entity.id ? relation.to : relation.from;
      return {
        relation,
        entity: entities.find((candidate) => candidate.id === otherId),
      };
    });
  const sources = [
    ...new Set(connectedRelations.map(({ relation }) => relation.source)),
  ];

  return (
    <Card className="details-panel">
      <div className="details-content" key={entity.id}>
        <div className="details-heading">
          <div>
            <p className="eyebrow">Selected entity</p>
            <h2 className="mono-text detail-entity-name">{entity.value}</h2>
          </div>
        </div>
        <div className="detail-chips">
          <Badge variant={visualType === 'other' ? 'default' : visualType}>
            <span className={`entity-shape entity-shape--${visualType}`} />
            {entityTypeLabel(visualType)}
          </Badge>
          {sources.length === 0 ? (
            <Badge variant="default">Seed entity</Badge>
          ) : (
            sources.map((source) => (
              <Badge key={source} variant="default">
                Found by {source}
              </Badge>
            ))
          )}
        </div>

        <section className="detail-section" aria-labelledby="relations-title">
          <h3 id="relations-title">Relations</h3>
          {connectedRelations.length === 0 ? (
            <p className="detail-muted">No relations recorded.</p>
          ) : (
            <ul className="relation-list">
              {connectedRelations.map(
                ({ relation, entity: connectedEntity }) => (
                  <li
                    className="relation-row"
                    key={`${relation.from}-${relation.to}-${relation.kind}`}
                  >
                    <span className="relation-kind mono-text">
                      {relation.kind}
                    </span>
                    {connectedEntity === undefined ? (
                      <span className="detail-muted">Unknown entity</span>
                    ) : (
                      <button
                        className="relation-entity mono-text"
                        onClick={() => onSelectEntity(connectedEntity.id)}
                        type="button"
                      >
                        {connectedEntity.value}
                      </button>
                    )}
                  </li>
                ),
              )}
            </ul>
          )}
        </section>

        <section className="detail-section" aria-labelledby="metadata-title">
          <h3 id="metadata-title">Metadata</h3>
          {Object.keys(entity.meta ?? {}).length === 0 ? (
            <p className="detail-muted">No metadata collected.</p>
          ) : (
            <pre className="metadata-block mono-text">
              {JSON.stringify(entity.meta, null, 2)}
            </pre>
          )}
        </section>

        <div className="detail-actions">
          <Button
            disabled
            title="Node pinning is not implemented yet."
            variant="outline"
          >
            <Pin aria-hidden="true" size={15} />
            Pin node
          </Button>
          <Button
            disabled
            title="Collector expansion is not implemented yet."
            variant="outline"
          >
            <Expand aria-hidden="true" size={15} />
            Expand
          </Button>
        </div>
      </div>
    </Card>
  );
}
