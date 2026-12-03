import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLogRepository,
  CasesRepository,
  EncryptedSettingsRepository,
  GraphRepository,
  SettingsRepository,
  TraceDatabase,
} from './index.js';

describe('IndexedDB repositories', () => {
  let database: TraceDatabase;

  beforeEach(() => {
    database = new TraceDatabase(`TraceTest-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    database.close();
    await database.delete();
  });

  it('creates cases and rejects blank names', async () => {
    const cases = new CasesRepository(database);

    await expect(cases.create('   ')).rejects.toThrow('must not be empty');
    const created = await cases.create('  Research case  ');

    expect(created.name).toBe('Research case');
    expect(await cases.get(created.id)).toEqual(created);
    expect(await cases.list()).toEqual([created]);
  });

  it('saves graph data and the matching audit event atomically', async () => {
    const cases = new CasesRepository(database);
    const graph = new GraphRepository(database);
    const auditLog = new AuditLogRepository(database);
    const created = await cases.create('Domain investigation');
    const seed = {
      id: 'seed-domain',
      type: 'domain' as const,
      value: 'example.com',
      meta: { rdap: { status: ['active'] } },
    };
    const ip = { id: 'ip-1', type: 'ip' as const, value: '192.0.2.1' };

    await graph.saveInvestigation(created.id, seed.value, {
      entities: [seed, ip],
      relations: [
        {
          from: seed.id,
          to: ip.id,
          kind: 'resolves_to',
          source: 'dns-over-https',
          confidence: 1,
        },
      ],
      status: 'partial',
      truncated: { reason: 'maxEntities', dropped: 3 },
    });

    const storedGraph = await graph.get(created.id);
    expect(storedGraph.entities).toEqual(
      expect.arrayContaining([
        { ...seed, caseId: created.id },
        { ...ip, caseId: created.id },
      ]),
    );
    expect(storedGraph.relations).toEqual(
      expect.arrayContaining([
        {
          caseId: created.id,
          from: seed.id,
          to: ip.id,
          kind: 'resolves_to',
          source: 'dns-over-https',
          confidence: 1,
        },
      ]),
    );
    await expect(auditLog.listByCase(created.id)).resolves.toMatchObject([
      {
        caseId: created.id,
        actor: 'local-user',
        action: 'case.investigated',
        target: 'example.com',
        details: {
          status: 'partial',
          entityCount: 2,
          relationCount: 1,
          truncated: { reason: 'maxEntities', dropped: 3 },
        },
      },
    ]);
  });

  it('merges new entity metadata with metadata already stored for the case', async () => {
    const cases = new CasesRepository(database);
    const graph = new GraphRepository(database);
    const created = await cases.create('Metadata merge');
    const seed = {
      id: 'seed-domain',
      type: 'domain' as const,
      value: 'example.com',
    };

    await graph.saveInvestigation(created.id, seed.value, {
      entities: [{ ...seed, meta: { rdap: { status: ['active'] } } }],
      relations: [],
      status: 'completed',
    });
    await graph.saveInvestigation(created.id, seed.value, {
      entities: [{ ...seed, meta: { dns: { txt: ['v=spf1 -all'] } } }],
      relations: [],
      status: 'completed',
    });

    await expect(graph.get(created.id)).resolves.toMatchObject({
      entities: [
        {
          ...seed,
          caseId: created.id,
          meta: {
            rdap: { status: ['active'] },
            dns: { txt: ['v=spf1 -all'] },
          },
        },
      ],
    });
  });

  it('rolls back graph and audit writes when the case does not exist', async () => {
    const graph = new GraphRepository(database);
    const auditLog = new AuditLogRepository(database);

    await expect(
      graph.saveInvestigation('missing-case', 'example.com', {
        entities: [{ id: 'seed', type: 'domain', value: 'example.com' }],
        relations: [],
        status: 'partial',
      }),
    ).rejects.toThrow('does not exist');
    await expect(database.entities.count()).resolves.toBe(0);
    await expect(database.auditLog.count()).resolves.toBe(0);
    await expect(auditLog.listByCase('missing-case')).resolves.toEqual([]);
  });

  it('stores settings by key', async () => {
    const settings = new SettingsRepository(database);

    await expect(settings.set(' ', true)).rejects.toThrow('must not be empty');
    await settings.set('theme', 'dark');
    await expect(settings.get('theme')).resolves.toMatchObject({
      key: 'theme',
      value: 'dark',
    });
    await settings.delete('theme');
    await expect(settings.get('theme')).resolves.toBeUndefined();
  });

  it('encrypts secret settings and requires the original passphrase to read them', async () => {
    const settings = new SettingsRepository(database);
    const encryptedSettings = new EncryptedSettingsRepository(settings);

    await expect(
      encryptedSettings.set('service-key', 'secret-api-key', ''),
    ).rejects.toThrow('Passphrase must not be empty');
    await encryptedSettings.set(
      'service-key',
      'secret-api-key',
      'correct horse',
    );

    const stored = await settings.get('encrypted:service-key');
    expect(JSON.stringify(stored?.value)).not.toContain('secret-api-key');
    await expect(
      encryptedSettings.get('service-key', 'correct horse'),
    ).resolves.toBe('secret-api-key');
    await expect(
      encryptedSettings.get('service-key', 'wrong passphrase'),
    ).rejects.toThrow('Unable to decrypt setting');
  });
});
