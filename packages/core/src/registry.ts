import type { Entity, EntityType } from '@trace/shared';
import type { Collector } from './types.js';

function assertPositiveInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive safe integer`);
  }
}

export class CollectorRegistry {
  private readonly collectors = new Map<string, Collector>();

  constructor(collectors: readonly Collector[] = []) {
    for (const collector of collectors) {
      this.register(collector);
    }
  }

  register(collector: Collector): void {
    if (collector.name.trim().length === 0) {
      throw new Error('Collector name must not be empty');
    }
    if (this.collectors.has(collector.name)) {
      throw new Error(`Collector "${collector.name}" is already registered`);
    }
    if (collector.allowedHosts.length === 0) {
      throw new Error(
        `Collector "${collector.name}" must allow at least one host`,
      );
    }

    assertPositiveInteger(
      collector.rateLimit.intervalMs,
      `${collector.name} rate limit interval`,
    );
    assertPositiveInteger(
      collector.rateLimit.maxRequests,
      `${collector.name} rate limit request count`,
    );
    assertPositiveInteger(
      collector.requestPolicy.timeoutMs,
      `${collector.name} timeout`,
    );
    if (
      !Number.isSafeInteger(collector.requestPolicy.retries) ||
      collector.requestPolicy.retries < 0
    ) {
      throw new Error(
        `${collector.name} retries must be a non-negative integer`,
      );
    }
    if (
      !Number.isSafeInteger(collector.requestPolicy.retryBaseDelayMs) ||
      collector.requestPolicy.retryBaseDelayMs < 0
    ) {
      throw new Error(
        `${collector.name} retry delay must be a non-negative integer`,
      );
    }

    this.collectors.set(collector.name, collector);
  }

  getAll(): readonly Collector[] {
    return [...this.collectors.values()];
  }

  matching(type: EntityType): readonly Collector[] {
    return this.getAll().filter(
      (collector) => collector.passive && collector.accepts.includes(type),
    );
  }

  matchingEntity(entity: Entity): readonly Collector[] {
    return this.getAll().filter(
      (collector) =>
        collector.passive &&
        collector.accepts.includes(entity.type) &&
        (collector.supports === undefined || collector.supports(entity)),
    );
  }
}
