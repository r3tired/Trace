import { normalizeDomain, type Entity } from '@trace/shared';
import type { Collector, CollectorResult } from '@trace/core';
import { z } from 'zod';
import { createEntity, DEFAULT_REQUEST_POLICY, relation } from './shared.js';

const CRT_SH_RESPONSE_SCHEMA = z.array(
  z
    .object({
      name_value: z.string(),
      entry_timestamp: z.string().optional(),
      not_before: z.string().optional(),
      not_after: z.string().optional(),
    })
    .passthrough(),
);

export const CRT_SH_COLLECTOR_NAME = 'crt.sh';

export class CrtShCollector implements Collector {
  readonly name = CRT_SH_COLLECTOR_NAME;
  readonly accepts = ['domain'] as const;
  readonly passive = true;
  readonly allowedHosts = ['crt.sh'] as const;
  readonly rateLimit = {
    intervalMs: 10_000,
    maxRequests: 1,
  } as const;
  readonly requestPolicy = DEFAULT_REQUEST_POLICY;

  async run(
    input: Entity,
    { transport, signal }: Parameters<Collector['run']>[1],
  ): Promise<CollectorResult> {
    const domain = normalizeDomain(input.value);
    const url = new URL('https://crt.sh/');
    url.searchParams.set('q', `%.${domain}`);
    url.searchParams.set('output', 'json');

    const records = await transport.fetchJson(
      url,
      CRT_SH_RESPONSE_SCHEMA,
      signal ? { signal } : {},
    );
    const subdomains = new Map<string, Entity>();

    for (const record of records) {
      for (const name of record.name_value.split(/\r?\n/)) {
        const candidate = name.trim().replace(/^\*\./, '');
        if (candidate.length === 0) {
          continue;
        }

        let normalized: string;
        try {
          normalized = normalizeDomain(candidate);
        } catch (error) {
          if (error instanceof Error && error.message === 'Invalid domain') {
            continue;
          }
          throw error;
        }

        if (normalized === domain || !normalized.endsWith(`.${domain}`)) {
          continue;
        }
        subdomains.set(normalized, createEntity('domain', normalized));
      }
    }

    const entities = [...subdomains.values()];
    return {
      entities,
      relations: entities.map((entity) =>
        relation(input, entity, 'subdomain_of', this.name),
      ),
    };
  }
}
