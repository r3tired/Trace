import type { z } from 'zod';
import type { EntitySchema, RelationSchema } from './schemas.js';
export declare const ENTITY_TYPES: readonly ["domain", "ip", "email", "username", "url", "org"];
export type EntityType = (typeof ENTITY_TYPES)[number];
export type Entity = z.infer<typeof EntitySchema>;
export type Relation = z.infer<typeof RelationSchema>;
//# sourceMappingURL=types.d.ts.map