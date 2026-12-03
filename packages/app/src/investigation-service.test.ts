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

function makeCollector(
  name: string,
  run: Collector['run'],
  accepts: Collector['accepts'] = ['domain'],
): Collector {
  return {
    name,
    accepts,
    passive: true,
    allowedHosts: ['api.example.test'],
    rateLimit: { intervalMs: 1_000, maxRequests: 1 },
    requestPolicy: { timeoutMs: 1_000, retries: 0, retryBaseDelayMs: 0 },
    run,
  };
}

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

  it('saves each completed collector batch before the investigation finishes', async () => {
    const cases = new CasesRepository(database);
    const graph = new GraphRepository(database);
    const auditLog = new AuditLogRepository(database);
    const createdCase = await cases.create('Incremental save');
    const firstIp: Entity = {
      id: 'ip-first',
      type: 'ip',
      value: '192.0.2.1',
    };
    const secondIp: Entity = {
      id: 'ip-second',
      type: 'ip',
      value: '192.0.2.2',
    };
    let releaseSecond!: () => void;
    const secondGate = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    let firstBatchSaved!: () => void;
    const firstBatchSavedPromise = new Promise<void>((resolve) => {
      firstBatchSaved = resolve;
    });
    const snapshotHandler = vi.fn(() => firstBatchSaved());
    const relation = (to: string, source: string) => ({
      from: seed.id,
      to,
      kind: 'resolves_to',
      source,
      confidence: 1,
    });
    const service = createInvestigationService({
      database,
      collectors: [
        makeCollector('first', async () => ({
          entities: [firstIp],
          relations: [relation(firstIp.id, 'first')],
        })),
        makeCollector('second', async () => {
          await secondGate;
          return {
            entities: [secondIp],
            relations: [relation(secondIp.id, 'second')],
          };
        }),
      ],
      maxDepth: 1,
      fetchImpl: vi.fn(),
    });

    const investigation = service.runInvestigation(createdCase.id, seed, {
      onSnapshot: snapshotHandler,
    });
    await firstBatchSavedPromise;

    const intermediateGraph = await graph.get(createdCase.id);
    expect(intermediateGraph.entities).toHaveLength(2);
    expect(intermediateGraph.entities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: seed.id }),
        expect.objectContaining({ id: firstIp.id }),
      ]),
    );
    expect(intermediateGraph.relations).toHaveLength(1);
    await expect(auditLog.listByCase(createdCase.id)).resolves.toEqual([]);

    releaseSecond();
    const result = await investigation;

    expect(result.entities).toHaveLength(3);
    const finalGraph = await graph.get(createdCase.id);
    expect(finalGraph.entities).toHaveLength(3);
    expect(finalGraph.relations).toHaveLength(2);
    expect(snapshotHandler).toHaveBeenCalledTimes(2);
    await expect(auditLog.listByCase(createdCase.id)).resolves.toHaveLength(1);
  });

  it('preserves earlier batches when a later collector fails', async () => {
    const cases = new CasesRepository(database);
    const graph = new GraphRepository(database);
    const auditLog = new AuditLogRepository(database);
    const createdCase = await cases.create('Partial batch');
    const ip: Entity = {
      id: 'ip-saved',
      type: 'ip',
      value: '192.0.2.8',
    };
    let signalBatchSaved!: () => void;
    const batchSaved = new Promise<void>((resolve) => {
      signalBatchSaved = resolve;
    });
    const service = createInvestigationService({
      database,
      collectors: [
        makeCollector('saved', async () => ({
          entities: [ip],
          relations: [
            {
              from: seed.id,
              to: ip.id,
              kind: 'resolves_to',
              source: 'saved',
              confidence: 1,
            },
          ],
        })),
        makeCollector('failing', async () => {
          await batchSaved;
          throw new Error('simulated collector failure');
        }),
      ],
      maxDepth: 1,
      fetchImpl: vi.fn(),
    });

    const result = await service.runInvestigation(createdCase.id, seed, {
      onSnapshot: () => signalBatchSaved(),
    });

    expect(result.status).toBe('partial');
    await expect(graph.get(createdCase.id)).resolves.toMatchObject({
      entities: expect.arrayContaining([
        expect.objectContaining({ id: seed.id }),
        expect.objectContaining({ id: ip.id }),
      ]),
      relations: [expect.objectContaining({ to: ip.id })],
    });
    await expect(auditLog.listByCase(createdCase.id)).resolves.toMatchObject([
      { details: { status: 'partial' } },
    ]);
  });

  it('saves partial results and one cancellation audit entry when aborted', async () => {
    const cases = new CasesRepository(database);
    const graph = new GraphRepository(database);
    const auditLog = new AuditLogRepository(database);
    const createdCase = await cases.create('Cancelled investigation');
    const ipOne: Entity = {
      id: 'ip-one',
      type: 'ip',
      value: '192.0.2.1',
    };
    const ipTwo: Entity = {
      id: 'ip-two',
      type: 'ip',
      value: '192.0.2.2',
    };
    const controller = new AbortController();
    let firstBatchSaved!: () => void;
    const firstBatchSavedPromise = new Promise<void>((resolve) => {
      firstBatchSaved = resolve;
    });
    let collectorStarted!: () => void;
    const collectorStartedPromise = new Promise<void>((resolve) => {
      collectorStarted = resolve;
    });
    const service = createInvestigationService({
      database,
      collectors: [
        makeCollector(
          'cancellable',
          async (input, context) => {
            if (input.type === 'domain') {
              return {
                entities: [ipOne, ipTwo],
                relations: [ipOne, ipTwo].map((ip) => ({
                  from: seed.id,
                  to: ip.id,
                  kind: 'resolves_to',
                  source: 'cancellable',
                  confidence: 1,
                })),
              };
            }

            collectorStarted();
            const signal = context.signal;
            if (signal === undefined) {
              throw new Error('Expected an investigation abort signal');
            }
            await new Promise<void>((_resolve, reject) => {
              signal.addEventListener('abort', () => reject(signal.reason), {
                once: true,
              });
            });
            return { entities: [], relations: [] };
          },
          ['domain', 'ip'],
        ),
      ],
      maxDepth: 2,
      fetchImpl: vi.fn(),
    });

    const investigation = service.runInvestigation(createdCase.id, seed, {
      signal: controller.signal,
      onSnapshot: () => firstBatchSaved(),
    });
    await Promise.all([firstBatchSavedPromise, collectorStartedPromise]);
    controller.abort();

    const result = await investigation;
    expect(result).toMatchObject({
      status: 'partial',
      cancelled: true,
      errors: [],
    });
    await expect(graph.get(createdCase.id)).resolves.toMatchObject({
      entities: expect.arrayContaining([
        expect.objectContaining({ id: seed.id }),
        expect.objectContaining({ id: ipOne.id }),
        expect.objectContaining({ id: ipTwo.id }),
      ]),
      relations: expect.arrayContaining([
        expect.objectContaining({ to: ipOne.id }),
        expect.objectContaining({ to: ipTwo.id }),
      ]),
    });
    await expect(auditLog.listByCase(createdCase.id)).resolves.toMatchObject([
      { details: { status: 'partial', note: 'Cancelled' } },
    ]);
  });
});
