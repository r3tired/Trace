import { Dexie, type Table } from 'dexie';
import type {
  AuditLogRecord,
  CaseRecord,
  EntityRecord,
  RelationRecord,
  SettingRecord,
} from './schema.js';

export class TraceDatabase extends Dexie {
  cases!: Table<CaseRecord, string>;
  entities!: Table<EntityRecord, [string, string]>;
  relations!: Table<RelationRecord, [string, string, string, string, string]>;
  auditLog!: Table<AuditLogRecord, number>;
  settings!: Table<SettingRecord, string>;

  constructor(name = 'TraceDatabase') {
    super(name);
    this.version(1).stores({
      cases: '&id, name, createdAt, updatedAt',
      entities: '&[caseId+id], [caseId+type], [caseId+value]',
      relations: '&[caseId+from+to+kind+source], [caseId+from], [caseId+to]',
      auditLog: '++id, caseId, occurredAt, [caseId+occurredAt]',
      settings: '&key',
    });
  }
}
