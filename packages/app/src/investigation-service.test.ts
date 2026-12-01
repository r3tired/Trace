import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entity } from '@trace/shared';
import type { Collector } from '@trace/core';
import {
  AuditLogRepository,
  CasesRepository,
  GraphRepository,
  TraceDatabase,
} from '@trace/storage';
import { createInvestigationService } from './investigation-service.js';

const seed: Entity = {
  id: 'seed-domain',
  type: 'domain',
  value: 'example.com',
  meta: { existing: { preserved: true } },
};

describe('investigation service', () => {
  let database: TraceDatabase;

  beforeEach(() => {
    database = new TraceDatabase(`TraceAppTest-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    database.close();
    await database.delete();
  });

  it('emits collector progress and persists the investigation graph', async () => {
    const cases = new CasesRepository(database);
    const graph = new GraphRepository(database);
    const auditLog = new AuditLogRepository(database);
    const createdCase = await cases.create('Service integration');
    const ip: Entity = {
      id: 'ip-1',
      type: 'ip',
      value: '192.0.2.1',
    };
    const collector: Collector = {
      name: 'fake',
      accepts: ['domain'],
      passive: true,
      allowedHosts: ['api.example.test'],
      rateLimit: { intervalMs: 1_000, maxRequests: 1 },
      requestPolicy: { timeoutMs: 1_000, retries: 0, retryBaseDelayMs: 0 },
      run: vi.fn(
        async (): Promise<{
          entities: Entity[];
          relations: {
            from: string;
            to: string;
            kind: string;
            source: string;
            confidence: number;
          }[];
        }> => ({
          entities: [ip],
          relations: [
            {
              from: seed.id,
              to: ip.id,
              kind: 'resolves_to',
              source: 'fake',
              confidence: 1,
            },
          ],
        }),
      ),
    };
    const service = createInvestigationService({
      database,
      collectors: [collector],
      maxDepth: 1,
      fetchImpl: vi.fn(),
    });
    const progressTypes: string[] = [];

    const result = await service.runInvestigation(createdCase.id, seed, {
      onProgress: (event) => progressTypes.push(event.type),
    });

    expect(result.status).toBe('completed');
    expect(collector.run).toHaveBeenCalledOnce();
    expect(progressTypes).toContain('collector-started');
    expect(progressTypes).toContain('collector-completed');
    expect(progressTypes.at(-1)).toBe('investigation-completed');
    await expect(graph.get(createdCase.id)).resolves.toMatchObject({
      entities: expect.arrayContaining([
        { ...seed, caseId: createdCase.id },
        { ...ip, caseId: createdCase.id },
      ]),
      relations: expect.arrayContaining([
        {
          caseId: createdCase.id,
          from: seed.id,
          to: ip.id,
          kind: 'resolves_to',
          source: 'fake',
          confidence: 1,
        },
      ]),
    });
    await expect(auditLog.listByCase(createdCase.id)).resolves.toMatchObject([
      {
        target: seed.value,
        details: { status: 'completed', entityCount: 2, relationCount: 1 },
      },
    ]);
  });
});
