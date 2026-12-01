import type { EntityRecord, RelationRecord } from '@trace/storage';

export type EntityVisualType = 'domain' | 'ip' | 'nameserver' | 'other';

export function getEntityVisualType(
  entity: EntityRecord,
  relations: readonly RelationRecord[],
): EntityVisualType {
  if (entity.type === 'ip') {
    return 'ip';
  }
  if (
    entity.type === 'domain' &&
    relations.some(
      (relation) =>
        relation.kind === 'has_nameserver' && relation.to === entity.id,
    )
  ) {
    return 'nameserver';
  }
  return entity.type === 'domain' ? 'domain' : 'other';
}

export function entityTypeLabel(type: EntityVisualType): string {
  switch (type) {
    case 'ip':
      return 'IP address';
    case 'nameserver':
      return 'Nameserver';
    case 'domain':
      return 'Domain';
    case 'other':
      return 'Other';
  }
}
