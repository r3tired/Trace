import type { z } from 'zod';
import type { EntitySchema, RelationSchema } from './schemas.js';

export const ENTITY_TYPES = [
  'domain',
  'ip',
  'email',
  'username',
  'url',
  'org',
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];
export type Entity = z.infer<typeof EntitySchema>;
export type Relation = z.infer<typeof RelationSchema>;
