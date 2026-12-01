import type { EntityRecord, RelationRecord } from '@trace/storage';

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
      <section className="panel details-panel">
        <p className="eyebrow">Entity details</p>
        <div className="details-empty">
          <span className="empty-icon">◈</span>
          <p>Select an entity to inspect its evidence.</p>
        </div>
      </section>
    );
  }

  const connections = relations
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

  return (
    <section className="panel details-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Entity details</p>
          <h2>{entity.type}</h2>
        </div>
        <span className="type-pill">{entity.type}</span>
      </div>
      <div className="detail-block">
        <span className="detail-label">Value</span>
        <strong className="detail-value">{entity.value}</strong>
      </div>
      <div className="detail-block">
        <span className="detail-label">Connections</span>
        {connections.length === 0 ? (
          <span className="muted-copy">No relations recorded.</span>
        ) : (
          <ul className="connection-list">
            {connections.map(({ relation, entity: connectedEntity }) => (
              <li
                className="connection-item"
                key={`${relation.from}-${relation.to}-${relation.kind}`}
              >
                <span className="connection-kind">{relation.kind}</span>
                {connectedEntity === undefined ? (
                  <span className="muted-copy">Unknown entity</span>
                ) : (
                  <button
                    className="connection-link"
                    onClick={() => onSelectEntity(connectedEntity.id)}
                    type="button"
                  >
                    {connectedEntity.value}
                  </button>
                )}
                <span className="connection-source">{relation.source}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="detail-block">
        <span className="detail-label">Metadata</span>
        {Object.keys(entity.meta ?? {}).length === 0 ? (
          <span className="muted-copy">No metadata collected.</span>
        ) : (
          <pre className="metadata-block">
            {JSON.stringify(entity.meta, null, 2)}
          </pre>
        )}
      </div>
    </section>
  );
}
