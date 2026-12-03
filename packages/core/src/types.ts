import type {
  Entity,
  EntityType,
  InvestigationLimits,
  Relation,
} from '@trace/shared';
import type { JsonTransport } from './transport.js';

export interface RateLimit {
  readonly intervalMs: number;
  readonly maxRequests: number;
}

export interface RequestPolicy {
  readonly timeoutMs: number;
  readonly retries: number;
  readonly retryBaseDelayMs: number;
}

export interface CollectorResult {
  readonly entities: Entity[];
  readonly relations: Relation[];
}

export type InvestigationSnapshotHandler = (
  batch: CollectorResult,
) => void | Promise<void>;

export interface CollectorContext {
  readonly transport: JsonTransport;
  readonly signal?: AbortSignal;
}

export interface Collector {
  readonly name: string;
  readonly accepts: readonly EntityType[];
  readonly passive: boolean;
  readonly allowedHosts: readonly string[];
  readonly rateLimit: RateLimit;
  readonly requestPolicy: RequestPolicy;
  supports?(input: Entity): boolean;
  run(input: Entity, context: CollectorContext): Promise<CollectorResult>;
}

export interface CollectorError {
  readonly collectorName: string;
  readonly entityId: string;
  readonly message: string;
}

export type ProgressEvent =
  | {
      readonly type: 'entity-discovered';
      readonly entity: Entity;
      readonly depth: number;
      readonly entityCount: number;
    }
  | {
      readonly type: 'collector-started';
      readonly collectorName: string;
      readonly entity: Entity;
      readonly depth: number;
    }
  | {
      readonly type: 'collector-completed';
      readonly collectorName: string;
      readonly entity: Entity;
      readonly depth: number;
      readonly entityCount: number;
      readonly relationCount: number;
    }
  | {
      readonly type: 'collector-failed';
      readonly collectorName: string;
      readonly entity: Entity;
      readonly depth: number;
      readonly message: string;
    }
  | {
      readonly type: 'investigation-completed';
      readonly status: 'completed' | 'partial';
      readonly entityCount: number;
      readonly relationCount: number;
    }
  | {
      readonly type: 'investigation-cancelled';
    };

export interface InvestigationResult {
  readonly entities: Entity[];
  readonly relations: Relation[];
  readonly errors: CollectorError[];
  readonly status: 'completed' | 'partial';
  readonly cancelled?: boolean;
  readonly truncated?: InvestigationTruncation;
}

export interface InvestigationTruncation {
  readonly reason: 'maxEntities' | 'maxDepth';
  readonly dropped: number;
}

export interface InvestigationOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (event: ProgressEvent) => void;
  readonly onSnapshot?: InvestigationSnapshotHandler;
  readonly limits?: InvestigationLimits;
}
