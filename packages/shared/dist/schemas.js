import { z } from 'zod';
import { ENTITY_TYPES } from './types.js';
export const EntityTypeSchema = z.enum(ENTITY_TYPES);
export const EntitySchema = z.object({
    id: z.string().min(1),
    type: EntityTypeSchema,
    value: z.string().min(1),
    meta: z.record(z.string(), z.unknown()).optional(),
});
export const RelationSchema = z.object({
    from: z.string().min(1),
    to: z.string().min(1),
    kind: z.string().min(1),
    source: z.string().min(1),
    confidence: z.number().finite().min(0).max(1),
});
//# sourceMappingURL=schemas.js.map