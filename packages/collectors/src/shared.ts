import type { Entity, EntityType } from '@trace/shared';

export function createEntity(type: EntityType, value: string): Entity {
  return {
    id: `public:${type}:${encodeURIComponent(value)}`,
    type,
    value,
  };
}

export function relation(
  from: Entity,
  to: Entity,
  kind: string,
  source: string,
): {
  from: string;
  to: string;
  kind: string;
  source: string;
  confidence: number;
} {
  return {
    from: from.id,
    to: to.id,
    kind,
    source,
    confidence: 1,
  };
}

export const DEFAULT_REQUEST_POLICY = {
  timeoutMs: 10_000,
  retries: 2,
  retryBaseDelayMs: 500,
} as const;

export const DEFAULT_RATE_LIMIT = {
  intervalMs: 1_000,
  maxRequests: 1,
} as const;
