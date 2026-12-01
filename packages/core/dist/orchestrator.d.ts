import { type Entity } from '@trace/shared';
import { CollectorRegistry } from './registry.js';
import type { InvestigationOptions, InvestigationResult } from './types.js';
export interface OrchestratorConfig {
    readonly maxDepth: number;
    readonly maxEntities: number;
    readonly fetchImpl?: typeof fetch;
}
export declare class Orchestrator {
    private readonly registry;
    private readonly queues;
    private readonly transports;
    private readonly limits;
    constructor(registry: CollectorRegistry, config: OrchestratorConfig);
    investigate(seed: Entity, options?: InvestigationOptions): Promise<InvestigationResult>;
    private execute;
    private mergeResult;
}
//# sourceMappingURL=orchestrator.d.ts.map