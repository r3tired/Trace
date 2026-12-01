import type { Entity, EntityType } from '@trace/shared';
import type { Collector } from './types.js';
export declare class CollectorRegistry {
    private readonly collectors;
    constructor(collectors?: readonly Collector[]);
    register(collector: Collector): void;
    getAll(): readonly Collector[];
    matching(type: EntityType): readonly Collector[];
    matchingEntity(entity: Entity): readonly Collector[];
}
//# sourceMappingURL=registry.d.ts.map