import { Dexie } from 'dexie';
import type { TraceDatabase } from './database.js';
import type {
  AuditLogRecord,
  CaseRecord,
  EntityRecord,
  InvestigationSnapshot,
  RelationRecord,
  SettingRecord,
  StoredGraph,
} from './schema.js';

const DexieMinKey = Dexie.minKey;
const DexieMaxKey = Dexie.maxKey;

function createId(): string {
  return crypto.randomUUID();
}

export class CasesRepository {
  constructor(private readonly database: TraceDatabase) {}

  async create(name: string): Promise<CaseRecord> {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      throw new Error('Case name must not be empty');
    }

    const now = Date.now();
    const record: CaseRecord = {
      id: createId(),
      name: trimmedName,
      createdAt: now,
      updatedAt: now,
    };
    await this.database.cases.add(record);
    return record;
  }

  get(id: string): Promise<CaseRecord | undefined> {
    return this.database.cases.get(id);
  }

  list(): Promise<CaseRecord[]> {
    return this.database.cases.orderBy('updatedAt').reverse().toArray();
  }
}

export class GraphRepository {
  constructor(private readonly database: TraceDatabase) {}

  async saveInvestigation(
    caseId: string,
    target: string,
    result: InvestigationSnapshot,
  ): Promise<void> {
    await this.database.transaction(
      'rw',
      [
        this.database.cases,
        this.database.entities,
        this.database.relations,
        this.database.auditLog,
      ],
      async () => {
        const caseRecord = await this.database.cases.get(caseId);
        if (caseRecord === undefined) {
          throw new Error(`Case "${caseId}" does not exist`);
        }

        const existingEntities =
          result.entities.length === 0
            ? []
            : await this.database.entities
                .where('[caseId+id]')
                .anyOf(
                  result.entities.map(
                    (entity) => [caseId, entity.id] as [string, string],
                  ),
                )
                .toArray();
        const existingEntitiesById = new Map(
          existingEntities.map((entity) => [entity.id, entity]),
        );
        const entities: EntityRecord[] = result.entities.map((entity) => {
          const meta = {
            ...existingEntitiesById.get(entity.id)?.meta,
            ...entity.meta,
          };
          return {
            ...entity,
            ...(Object.keys(meta).length === 0 ? {} : { meta }),
            caseId,
          };
        });
        const relations: RelationRecord[] = result.relations.map(
          (relation) => ({
            ...relation,
            caseId,
          }),
        );
        const occurredAt = Date.now();
        const auditEntry: AuditLogRecord = {
          caseId,
          actor: 'local-user',
          action: 'case.investigated',
          target,
          occurredAt,
          details: {
            status: result.status,
            entityCount: entities.length,
            relationCount: relations.length,
          },
        };

        await this.database.entities.bulkPut(entities);
        await this.database.relations.bulkPut(relations);
        await this.database.auditLog.add(auditEntry);
        await this.database.cases.update(caseId, { updatedAt: occurredAt });
      },
    );
  }

  async get(caseId: string): Promise<StoredGraph> {
    const [entities, relations] = await Promise.all([
      this.database.entities
        .where('[caseId+id]')
        .between([caseId, DexieMinKey], [caseId, DexieMaxKey], true, true)
        .toArray(),
      this.database.relations
        .where('[caseId+from]')
        .between([caseId, DexieMinKey], [caseId, DexieMaxKey], true, true)
        .toArray(),
    ]);

    return { entities, relations };
  }
}

export class AuditLogRepository {
  constructor(private readonly database: TraceDatabase) {}

  listByCase(caseId: string): Promise<AuditLogRecord[]> {
    return this.database.auditLog
      .where('[caseId+occurredAt]')
      .between([caseId, DexieMinKey], [caseId, DexieMaxKey], true, true)
      .toArray();
  }
}

export class SettingsRepository {
  constructor(private readonly database: TraceDatabase) {}

  get(key: string): Promise<SettingRecord | undefined> {
    return this.database.settings.get(key);
  }

  async set(key: string, value: unknown): Promise<void> {
    const trimmedKey = key.trim();
    if (trimmedKey.length === 0) {
      throw new Error('Setting key must not be empty');
    }

    await this.database.settings.put({
      key: trimmedKey,
      value,
      updatedAt: Date.now(),
    });
  }

  delete(key: string): Promise<void> {
    return this.database.settings.delete(key);
  }
}
