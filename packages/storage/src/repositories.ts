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

  async saveBatch(
    caseId: string,
    batch: Pick<InvestigationSnapshot, 'entities' | 'relations'>,
  ): Promise<void> {
    await this.database.transaction(
      'rw',
      [this.database.cases, this.database.entities, this.database.relations],
      async () => {
        const caseRecord = await this.database.cases.get(caseId);
        if (caseRecord === undefined) {
          throw new Error(`Case "${caseId}" does not exist`);
        }

        await this.writeGraph(caseId, batch);
        await this.database.cases.update(caseId, { updatedAt: Date.now() });
      },
    );
  }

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

        await this.writeGraph(caseId, result);
        const occurredAt = Date.now();
        const auditEntry: AuditLogRecord = {
          caseId,
          actor: 'local-user',
          action: 'case.investigated',
          target,
          occurredAt,
          details: {
            status: result.status,
            entityCount: result.entities.length,
            relationCount: result.relations.length,
            ...(result.cancelled ? { note: 'Cancelled' as const } : {}),
            ...(result.truncated === undefined
              ? {}
              : { truncated: result.truncated }),
          },
        };

        await this.database.auditLog.add(auditEntry);
        await this.database.cases.update(caseId, { updatedAt: occurredAt });
      },
    );
  }

  private async writeGraph(
    caseId: string,
    snapshot: Pick<InvestigationSnapshot, 'entities' | 'relations'>,
  ): Promise<void> {
    const entityIds = [...new Set(snapshot.entities.map(({ id }) => id))];
    const existingEntities =
      entityIds.length === 0
        ? []
        : await this.database.entities
            .where('[caseId+id]')
            .anyOf(entityIds.map((id) => [caseId, id] as [string, string]))
            .toArray();
    const existingEntitiesById = new Map(
      existingEntities.map((entity) => [entity.id, entity]),
    );
    const entitiesById = new Map<string, EntityRecord>();
    for (const entity of snapshot.entities) {
      const meta = {
        ...existingEntitiesById.get(entity.id)?.meta,
        ...entitiesById.get(entity.id)?.meta,
        ...entity.meta,
      };
      entitiesById.set(entity.id, {
        ...entity,
        ...(Object.keys(meta).length === 0 ? {} : { meta }),
        caseId,
      });
    }

    const relationsByKey = new Map<string, RelationRecord>();
    for (const relation of snapshot.relations) {
      relationsByKey.set(
        JSON.stringify([
          relation.from,
          relation.to,
          relation.kind,
          relation.source,
        ]),
        { ...relation, caseId },
      );
    }

    await this.database.entities.bulkPut([...entitiesById.values()]);
    await this.database.relations.bulkPut([...relationsByKey.values()]);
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
