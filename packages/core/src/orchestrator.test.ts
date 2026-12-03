import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity } from '@trace/shared';
import { Orchestrator } from './orchestrator.js';
import { CollectorRegistry } from './registry.js';
import type { Collector, CollectorResult } from './types.js';

const seed: Entity = {
  id: 'seed-domain',
  type: 'domain',
  value: 'example.com',
};

function makeCollector(
  overrides: Partial<Collector> & Pick<Collector, 'name' | 'run'>,
): Collector {
  return {
    name: overrides.name,
    accepts: overrides.accepts ?? ['domain'],
    passive: overrides.passive ?? true,
    allowedHosts: overrides.allowedHosts ?? ['api.example.test'],
    rateLimit: overrides.rateLimit ?? {
      maxRequests: 10,
      intervalMs: 1_000,
    },
    requestPolicy: overrides.requestPolicy ?? {
      timeoutMs: 5_000,
      retries: 1,
      retryBaseDelayMs: 0,
    },
    ...(overrides.supports === undefined
      ? {}
      : { supports: overrides.supports }),
    run: overrides.run,
  };
}

function createOrchestrator(
  collectors: readonly Collector[],
  maxDepth = 2,
  maxEntities = 20,
): Orchestrator {
  return new Orchestrator(new CollectorRegistry(collectors), {
    maxDepth,
    maxEntities,
  });
}

describe('Orchestrator', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('recursively runs passive collectors and deduplicates entities and relations', async () => {
    const collector = makeCollector({
      name: 'fake',
      accepts: ['domain', 'ip'],
      run: vi.fn(async (input): Promise<CollectorResult> => {
        if (input.type === 'domain') {
          return {
            entities: [{ id: 'ip-first', type: 'ip', value: '192.0.2.1' }],
            relations: [
              {
                from: seed.id,
                to: 'ip-first',
                kind: 'resolves_to',
                source: 'fake',
                confidence: 0.6,
              },
            ],
          };
        }

        return {
          entities: [{ id: 'ip-alias', type: 'ip', value: '192.0.2.1' }],
          relations: [
            {
              from: seed.id,
              to: 'ip-alias',
              kind: 'resolves_to',
              source: 'fake',
              confidence: 0.9,
            },
          ],
        };
      }),
    });
    const events: string[] = [];

    const result = await createOrchestrator([collector]).investigate(seed, {
      onProgress: (event) => events.push(event.type),
    });

    expect(collector.run).toHaveBeenCalledTimes(2);
    expect(result.entities).toHaveLength(2);
    expect(result.relations).toEqual([
      {
        from: seed.id,
        to: 'ip-first',
        kind: 'resolves_to',
        source: 'fake',
        confidence: 0.9,
      },
    ]);
    expect(result.status).toBe('completed');
    expect(events).toContain('collector-started');
    expect(events).toContain('investigation-completed');
  });

  it('does not run non-passive collectors', async () => {
    const run = vi.fn(async (): Promise<CollectorResult> => ({
      entities: [],
      relations: [],
    }));

    const result = await createOrchestrator([
      makeCollector({ name: 'active', passive: false, run }),
    ]).investigate(seed);

    expect(run).not.toHaveBeenCalled();
    expect(result.status).toBe('completed');
    expect(result.entities).toEqual([seed]);
  });

  it('merges metadata from collectors enriching the same entity', async () => {
    const dns = makeCollector({
      name: 'dns',
      run: async (): Promise<CollectorResult> => ({
        entities: [{ ...seed, meta: { dns: { txt: ['v=spf1 -all'] } } }],
        relations: [],
      }),
    });
    const rdap = makeCollector({
      name: 'rdap',
      run: async (): Promise<CollectorResult> => ({
        entities: [{ ...seed, meta: { rdap: { status: ['active'] } } }],
        relations: [],
      }),
    });

    const result = await createOrchestrator([dns, rdap], 1).investigate(seed);

    expect(result.entities).toEqual([
      {
        ...seed,
        meta: {
          dns: { txt: ['v=spf1 -all'] },
          rdap: { status: ['active'] },
        },
      },
    ]);
  });

  it('does not schedule collectors that do not support the entity value', async () => {
    const run = vi.fn(async (): Promise<CollectorResult> => ({
      entities: [],
      relations: [],
    }));

    const result = await createOrchestrator([
      makeCollector({
        name: 'tld-specific',
        supports: (entity) => entity.value.endsWith('.org'),
        run,
      }),
    ]).investigate(seed);

    expect(run).not.toHaveBeenCalled();
    expect(result.status).toBe('completed');
  });

  it('caps unique entities and reports a partial result', async () => {
    const collector = makeCollector({
      name: 'fake',
      run: async (): Promise<CollectorResult> => ({
        entities: [
          { id: 'ip-one', type: 'ip', value: '192.0.2.1' },
          { id: 'ip-two', type: 'ip', value: '192.0.2.2' },
        ],
        relations: [],
      }),
    });

    const result = await createOrchestrator([collector], 1, 2).investigate(
      seed,
    );

    expect(result.entities).toHaveLength(2);
    expect(result.status).toBe('partial');
    expect(result.truncated).toEqual({ reason: 'maxEntities', dropped: 1 });
  });

  it('reports entities left unexpanded when max depth is reached', async () => {
    const collector = makeCollector({
      name: 'depth-limited',
      accepts: ['domain', 'ip'],
      run: async (input): Promise<CollectorResult> => ({
        entities:
          input.type === 'domain'
            ? [{ id: 'ip-one', type: 'ip', value: '192.0.2.1' }]
            : [],
        relations: [],
      }),
    });

    const result = await createOrchestrator([collector], 1).investigate(seed);

    expect(result.status).toBe('partial');
    expect(result.truncated).toEqual({ reason: 'maxDepth', dropped: 1 });
  });

  it('reports malformed collector relations without accepting their entities', async () => {
    const collector = makeCollector({
      name: 'fake',
      run: async (): Promise<CollectorResult> => ({
        entities: [{ id: 'ip-one', type: 'ip', value: '192.0.2.1' }],
        relations: [
          {
            from: seed.id,
            to: 'missing-entity',
            kind: 'resolves_to',
            source: 'fake',
            confidence: 0.8,
          },
        ],
      }),
    });
    const events: string[] = [];

    const result = await createOrchestrator([collector], 1).investigate(seed, {
      onProgress: (event) => events.push(event.type),
    });

    expect(result.status).toBe('partial');
    expect(result.entities).toEqual([seed]);
    expect(result.errors[0]?.message).toContain('unknown entity');
    expect(events).toContain('collector-failed');
  });

  it('rejects relations that claim a different collector as their source', async () => {
    const collector = makeCollector({
      name: 'fake',
      run: async (): Promise<CollectorResult> => ({
        entities: [{ id: 'ip-one', type: 'ip', value: '192.0.2.1' }],
        relations: [
          {
            from: seed.id,
            to: 'ip-one',
            kind: 'resolves_to',
            source: 'untrusted-source',
            confidence: 0.8,
          },
        ],
      }),
    });

    const result = await createOrchestrator([collector], 1).investigate(seed);

    expect(result.status).toBe('partial');
    expect(result.entities).toEqual([seed]);
    expect(result.errors[0]?.message).toContain('invalid source');
  });

  it('applies the per-collector request interval across queued jobs', async () => {
    vi.useFakeTimers();
    const startedAt: number[] = [];
    const discoverer = makeCollector({
      name: 'discoverer',
      rateLimit: { maxRequests: 1, intervalMs: 1 },
      run: async (): Promise<CollectorResult> => ({
        entities: [
          { id: 'ip-one', type: 'ip', value: '192.0.2.1' },
          { id: 'ip-two', type: 'ip', value: '192.0.2.2' },
        ],
        relations: [],
      }),
    });
    const rateLimited = makeCollector({
      name: 'rate-limited',
      accepts: ['ip'],
      rateLimit: { maxRequests: 1, intervalMs: 100 },
      run: async (): Promise<CollectorResult> => {
        startedAt.push(Date.now());
        return { entities: [], relations: [] };
      },
    });

    const investigation = createOrchestrator(
      [discoverer, rateLimited],
      2,
    ).investigate(seed);
    await vi.advanceTimersByTimeAsync(0);
    expect(startedAt).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    const result = await investigation;

    expect(startedAt).toHaveLength(2);
    expect(startedAt[1]! - startedAt[0]!).toBeGreaterThanOrEqual(100);
    expect(result.status).toBe('completed');
  });

  it('cancels a running collector and removes queued jobs without errors', async () => {
    const controller = new AbortController();
    let signalFirstIpStarted!: () => void;
    const firstIpStarted = new Promise<void>((resolve) => {
      signalFirstIpStarted = resolve;
    });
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
    const collector = makeCollector({
      name: 'abortable',
      accepts: ['domain', 'ip'],
      rateLimit: { maxRequests: 1, intervalMs: 100 },
      run: vi.fn(async (input, context): Promise<CollectorResult> => {
        if (input.type === 'domain') {
          return { entities: [ipOne, ipTwo], relations: [] };
        }

        signalFirstIpStarted();
        return await new Promise<CollectorResult>((_resolve, reject) => {
          context.signal?.addEventListener(
            'abort',
            () => reject(context.signal?.reason),
            { once: true },
          );
        });
      }),
    });
    const snapshots: CollectorResult[] = [];
    const progress: string[] = [];
    const investigation = createOrchestrator([collector], 2).investigate(seed, {
      signal: controller.signal,
      onSnapshot: (batch) => {
        snapshots.push(batch);
      },
      onProgress: (event) => progress.push(event.type),
    });

    await firstIpStarted;
    controller.abort();
    const result = await investigation;

    expect(collector.run).toHaveBeenCalledTimes(2);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.entities).toEqual([ipOne, ipTwo]);
    expect(result).toMatchObject({
      status: 'partial',
      cancelled: true,
      errors: [],
    });
    expect(progress).toContain('investigation-cancelled');
    expect(progress).not.toContain('collector-failed');
  });
});
