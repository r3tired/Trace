import {
  CrtShCollector,
  DnsOverHttpsCollector,
  RdapCollector,
} from '@trace/collectors';
import type { Entity } from '@trace/shared';
import { GraphRepository, type TraceDatabase } from '@trace/storage';
import { CollectorRegistry, Orchestrator } from '@trace/core';
import type {
  Collector,
  InvestigationOptions,
  InvestigationResult,
} from '@trace/core';

export interface InvestigationServiceConfig {
  readonly database: TraceDatabase;
  readonly collectors?: readonly Collector[];
  readonly maxDepth?: number;
  readonly maxEntities?: number;
  readonly fetchImpl?: typeof fetch;
}

export interface InvestigationService {
  runInvestigation(
    caseId: string,
    seedEntity: Entity,
    options?: InvestigationOptions,
  ): Promise<InvestigationResult>;
}

export function createInvestigationService(
  config: InvestigationServiceConfig,
): InvestigationService {
  const registry = new CollectorRegistry(
    config.collectors ?? [
      new DnsOverHttpsCollector(),
      new RdapCollector(),
      new CrtShCollector(),
    ],
  );
  const orchestratorOptions = {
    maxDepth: config.maxDepth ?? 2,
    maxEntities: config.maxEntities ?? 100,
    ...(config.fetchImpl === undefined ? {} : { fetchImpl: config.fetchImpl }),
  };
  const orchestrator = new Orchestrator(registry, orchestratorOptions);
  const graphRepository = new GraphRepository(config.database);

  return {
    async runInvestigation(caseId, seedEntity, options = {}) {
      await graphRepository.saveBatch(caseId, {
        entities: [seedEntity],
        relations: [],
      });
      const result = await orchestrator.investigate(seedEntity, {
        ...options,
        onSnapshot: async (batch) => {
          if (batch.entities.length > 0 || batch.relations.length > 0) {
            await graphRepository.saveBatch(caseId, batch);
          }
          await options.onSnapshot?.(batch);
        },
      });
      await graphRepository.saveInvestigation(caseId, seedEntity.value, result);
      return result;
    },
  };
}
