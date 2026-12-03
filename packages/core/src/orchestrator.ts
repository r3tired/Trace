import PQueue from 'p-queue';
import {
  EntitySchema,
  InvestigationLimitsSchema,
  RelationSchema,
  type Entity,
  type Relation,
} from '@trace/shared';
import { z } from 'zod';
import { CollectorRegistry } from './registry.js';
import { JsonTransport } from './transport.js';
import type {
  Collector,
  CollectorError,
  CollectorResult,
  InvestigationOptions,
  InvestigationResult,
  ProgressEvent,
} from './types.js';

const CollectorResultSchema = z.object({
  entities: z.array(EntitySchema),
  relations: z.array(RelationSchema),
});

interface InvestigationLimits {
  readonly maxDepth: number;
  readonly maxEntities: number;
}

interface CollectorJob {
  readonly collector: Collector;
  readonly entity: Entity;
  readonly depth: number;
}

interface CollectorExecution {
  readonly job: CollectorJob;
  readonly result: CollectorResult;
}

function entityKey(entity: Entity): string {
  const value =
    entity.type === 'domain' || entity.type === 'ip' || entity.type === 'email'
      ? entity.value.trim().toLowerCase()
      : entity.value.trim();

  return JSON.stringify([entity.type, value]);
}

function relationKey(relation: Relation): string {
  return JSON.stringify([
    relation.from,
    relation.to,
    relation.kind,
    relation.source,
  ]);
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Collector failed unexpectedly';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw (
      signal.reason ??
      new DOMException('The operation was aborted', 'AbortError')
    );
  }
}

function validateLimit(value: number, name: string, allowZero: boolean): void {
  const min = allowZero ? 0 : 1;
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(
      `${name} must be a safe integer greater than or equal to ${min}`,
    );
  }
}

export interface OrchestratorConfig {
  readonly maxDepth: number;
  readonly maxEntities: number;
  readonly fetchImpl?: typeof fetch;
}

export class Orchestrator {
  private readonly queues = new Map<string, PQueue>();
  private readonly transports = new Map<string, JsonTransport>();
  private readonly limits: InvestigationLimits;

  constructor(
    private readonly registry: CollectorRegistry,
    config: OrchestratorConfig,
  ) {
    validateLimit(config.maxDepth, 'maxDepth', true);
    validateLimit(config.maxEntities, 'maxEntities', false);
    this.limits = {
      maxDepth: config.maxDepth,
      maxEntities: config.maxEntities,
    };

    for (const collector of registry.getAll()) {
      this.queues.set(
        collector.name,
        new PQueue({
          concurrency: 1,
          intervalCap: collector.rateLimit.maxRequests,
          interval: collector.rateLimit.intervalMs,
        }),
      );
      this.transports.set(
        collector.name,
        new JsonTransport(
          collector.allowedHosts,
          collector.requestPolicy,
          config.fetchImpl,
        ),
      );
    }
  }

  async investigate(
    seed: Entity,
    options: InvestigationOptions = {},
  ): Promise<InvestigationResult> {
    const validSeed = EntitySchema.parse(seed);
    const entitiesByKey = new Map<string, Entity>();
    const keyById = new Map<string, string>();
    const relationsByKey = new Map<string, Relation>();
    const errors: CollectorError[] = [];
    const onProgress = options.onProgress ?? (() => undefined);
    const limits =
      options.limits === undefined
        ? this.limits
        : InvestigationLimitsSchema.parse(options.limits);
    validateLimit(limits.maxDepth, 'maxDepth', true);
    validateLimit(limits.maxEntities, 'maxEntities', false);
    const droppedEntityKeys = new Set<string>();

    const addEntity = (
      entity: Entity,
      depth: number,
    ): { readonly entity: Entity | undefined; readonly added: boolean } => {
      const key = entityKey(entity);
      const existingIdKey = keyById.get(entity.id);
      if (existingIdKey !== undefined && existingIdKey !== key) {
        throw new Error(
          `Entity ID "${entity.id}" identifies multiple entities`,
        );
      }

      const existing = entitiesByKey.get(key);
      if (existing !== undefined) {
        keyById.set(entity.id, key);
        const mergedMeta = { ...existing.meta, ...entity.meta };
        const merged =
          Object.keys(mergedMeta).length > 0
            ? { ...existing, meta: mergedMeta }
            : existing;
        entitiesByKey.set(key, merged);
        keyById.set(merged.id, key);
        return { entity: merged, added: false };
      }
      if (entitiesByKey.size >= limits.maxEntities) {
        droppedEntityKeys.add(key);
        return { entity: undefined, added: false };
      }

      entitiesByKey.set(key, entity);
      keyById.set(entity.id, key);
      onProgress({
        type: 'entity-discovered',
        entity,
        depth,
        entityCount: entitiesByKey.size,
      });
      return { entity, added: true };
    };

    const seedResult = addEntity(validSeed, 0);
    const seedEntity = seedResult.entity;
    if (seedEntity === undefined) {
      throw new Error('Seed entity could not be added');
    }

    let frontier = [seedEntity];
    for (
      let depth = 0;
      depth < limits.maxDepth && frontier.length > 0;
      depth += 1
    ) {
      if (options.signal?.aborted) {
        break;
      }

      const jobs: CollectorJob[] = [];
      for (const entity of frontier) {
        for (const collector of this.registry.matchingEntity(entity)) {
          jobs.push({ collector, entity, depth });
        }
      }

      const nextFrontier: Entity[] = [];
      const snapshotErrors: unknown[] = [];
      await Promise.all(
        jobs.map(async (job) => {
          let execution: CollectorExecution;
          try {
            execution = await this.execute(job, options, onProgress);
          } catch (error) {
            if (options.signal?.aborted) {
              return;
            }
            const message = errorMessage(error);
            errors.push({
              collectorName: job.collector.name,
              entityId: job.entity.id,
              message,
            });
            onProgress({
              type: 'collector-failed',
              collectorName: job.collector.name,
              entity: job.entity,
              depth: job.depth,
              message,
            });
            return;
          }

          let batch: CollectorResult;
          try {
            batch = this.mergeResult(
              execution,
              depth + 1,
              entitiesByKey,
              keyById,
              relationsByKey,
              addEntity,
            );
            nextFrontier.push(...batch.entities);
          } catch (error) {
            const message = errorMessage(error);
            errors.push({
              collectorName: job.collector.name,
              entityId: job.entity.id,
              message,
            });
            onProgress({
              type: 'collector-failed',
              collectorName: job.collector.name,
              entity: job.entity,
              depth: job.depth,
              message,
            });
            return;
          }

          onProgress({
            type: 'collector-completed',
            collectorName: job.collector.name,
            entity: job.entity,
            depth: job.depth,
            entityCount: entitiesByKey.size,
            relationCount: relationsByKey.size,
          });
          try {
            await options.onSnapshot?.(batch);
          } catch (error) {
            snapshotErrors.push(error);
          }
        }),
      );
      if (snapshotErrors.length > 0) {
        throw snapshotErrors[0];
      }

      if (options.signal?.aborted) {
        break;
      }
      frontier = nextFrontier;
    }

    const cancelled = options.signal?.aborted ?? false;
    const depthLimitedEntities = cancelled
      ? []
      : frontier.filter(
          (entity) => this.registry.matchingEntity(entity).length > 0,
        );
    const truncated =
      droppedEntityKeys.size > 0
        ? { reason: 'maxEntities' as const, dropped: droppedEntityKeys.size }
        : depthLimitedEntities.length > 0
          ? {
              reason: 'maxDepth' as const,
              dropped: depthLimitedEntities.length,
            }
          : undefined;
    const status =
      errors.length > 0 || truncated !== undefined || cancelled
        ? 'partial'
        : 'completed';
    const result: InvestigationResult = {
      entities: [...entitiesByKey.values()],
      relations: [...relationsByKey.values()],
      errors,
      status,
      ...(cancelled ? { cancelled: true } : {}),
      ...(truncated === undefined ? {} : { truncated }),
    };
    if (cancelled) {
      onProgress({ type: 'investigation-cancelled' });
    }
    onProgress({
      type: 'investigation-completed',
      status,
      entityCount: result.entities.length,
      relationCount: result.relations.length,
    });

    return result;
  }

  private async execute(
    job: CollectorJob,
    options: InvestigationOptions,
    onProgress: (event: ProgressEvent) => void,
  ): Promise<CollectorExecution> {
    const queue = this.queues.get(job.collector.name);
    const transport = this.transports.get(job.collector.name);
    if (queue === undefined || transport === undefined) {
      throw new Error(`Collector "${job.collector.name}" is not initialized`);
    }

    const result = await queue.add(
      async () => {
        throwIfAborted(options.signal);
        onProgress({
          type: 'collector-started',
          collectorName: job.collector.name,
          entity: job.entity,
          depth: job.depth,
        });
        const context = options.signal
          ? { transport, signal: options.signal }
          : { transport };
        const result = await job.collector.run(job.entity, context);

        return {
          job,
          result: CollectorResultSchema.parse(result),
        };
      },
      options.signal === undefined ? undefined : { signal: options.signal },
    );
    if (result === undefined) {
      throw new Error(`Collector "${job.collector.name}" returned no result`);
    }
    return result;
  }

  private mergeResult(
    execution: CollectorExecution,
    depth: number,
    entitiesByKey: Map<string, Entity>,
    keyById: Map<string, string>,
    relationsByKey: Map<string, Relation>,
    addEntity: (
      entity: Entity,
      depth: number,
    ) => { readonly entity: Entity | undefined; readonly added: boolean },
  ): CollectorResult {
    const returnedIds = new Set(execution.result.entities.map(({ id }) => id));
    const validIds = new Set([...keyById.keys(), ...returnedIds]);
    const resultKeysById = new Map<string, string>();
    for (const entity of execution.result.entities) {
      const key = entityKey(entity);
      const existingKey = keyById.get(entity.id);
      const resultKey = resultKeysById.get(entity.id);
      if (
        (existingKey !== undefined && existingKey !== key) ||
        (resultKey !== undefined && resultKey !== key)
      ) {
        throw new Error(
          `Entity ID "${entity.id}" identifies multiple entities`,
        );
      }
      resultKeysById.set(entity.id, key);
    }

    for (const relation of execution.result.relations) {
      if (relation.source !== execution.job.collector.name) {
        throw new Error(
          `Collector "${execution.job.collector.name}" returned a relation with an invalid source`,
        );
      }
      if (!validIds.has(relation.from) || !validIds.has(relation.to)) {
        throw new Error(
          `Collector "${execution.job.collector.name}" returned a relation with an unknown entity`,
        );
      }
    }

    const discovered: Entity[] = [];
    for (const entity of execution.result.entities) {
      const result = addEntity(entity, depth);
      if (result.added && result.entity !== undefined) {
        discovered.push(result.entity);
      }
    }

    const discoveredRelations: Relation[] = [];
    for (const relation of execution.result.relations) {
      const fromKey = keyById.get(relation.from);
      const toKey = keyById.get(relation.to);
      if (fromKey === undefined || toKey === undefined) {
        continue;
      }

      const from = entitiesByKey.get(fromKey);
      const to = entitiesByKey.get(toKey);
      if (from === undefined || to === undefined) {
        continue;
      }

      const normalizedRelation = {
        ...relation,
        from: from.id,
        to: to.id,
      };
      const key = relationKey(normalizedRelation);
      const existing = relationsByKey.get(key);
      if (
        existing === undefined ||
        normalizedRelation.confidence > existing.confidence
      ) {
        relationsByKey.set(key, normalizedRelation);
        discoveredRelations.push(normalizedRelation);
      }
    }

    return { entities: discovered, relations: discoveredRelations };
  }
}
