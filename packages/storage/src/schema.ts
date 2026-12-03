import type { Entity, Relation } from '@trace/shared';

export interface CaseRecord {
  readonly id: string;
  readonly name: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface EntityRecord extends Entity {
  readonly caseId: string;
}

export interface RelationRecord extends Relation {
  readonly caseId: string;
}

export interface AuditLogRecord {
  readonly id?: number;
  readonly caseId: string;
  readonly actor: 'local-user';
  readonly action: 'case.investigated';
  readonly target: string;
  readonly occurredAt: number;
  readonly details: {
    readonly status: 'completed' | 'partial';
    readonly entityCount: number;
    readonly relationCount: number;
    readonly note?: 'Cancelled';
    readonly truncated?: {
      readonly reason: 'maxEntities' | 'maxDepth';
      readonly dropped: number;
    };
  };
}

export interface SettingRecord {
  readonly key: string;
  readonly value: unknown;
  readonly updatedAt: number;
}

export interface StoredGraph {
  readonly entities: EntityRecord[];
  readonly relations: RelationRecord[];
}

export interface InvestigationSnapshot {
  readonly entities: Entity[];
  readonly relations: Relation[];
  readonly status: 'completed' | 'partial';
  readonly cancelled?: boolean;
  readonly truncated?: {
    readonly reason: 'maxEntities' | 'maxDepth';
    readonly dropped: number;
  };
}
