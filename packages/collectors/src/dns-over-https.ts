import {
  isValidIp,
  normalizeDomain,
  normalizeIp,
  type Entity,
} from '@trace/shared';
import type { Collector, CollectorResult } from '@trace/core';
import { z } from 'zod';
import {
  createEntity,
  DEFAULT_RATE_LIMIT,
  DEFAULT_REQUEST_POLICY,
  relation,
} from './shared.js';

const DNS_RESPONSE_SCHEMA = z.object({
  Status: z.number().int(),
  Answer: z
    .array(
      z.object({
        name: z.string(),
        type: z.number().int(),
        TTL: z.number().int().nonnegative().optional(),
        data: z.string(),
      }),
    )
    .optional(),
});

const RECORD_TYPES = [
  { name: 'A', id: 1 },
  { name: 'AAAA', id: 28 },
  { name: 'MX', id: 15 },
  { name: 'NS', id: 2 },
  { name: 'TXT', id: 16 },
] as const;

export const DNS_OVER_HTTPS_COLLECTOR_NAME = 'dns-over-https';

export class DnsOverHttpsCollector implements Collector {
  readonly name = DNS_OVER_HTTPS_COLLECTOR_NAME;
  readonly accepts = ['domain'] as const;
  readonly passive = true;
  readonly allowedHosts = ['cloudflare-dns.com'] as const;
  readonly rateLimit = DEFAULT_RATE_LIMIT;
  readonly requestPolicy = DEFAULT_REQUEST_POLICY;

  async run(
    input: Entity,
    { transport, signal }: Parameters<Collector['run']>[1],
  ): Promise<CollectorResult> {
    const domain = normalizeDomain(input.value);
    const discovered = new Map<string, Entity>();
    const relations: CollectorResult['relations'] = [];
    const textRecords: string[] = [];

    for (const recordType of RECORD_TYPES) {
      const url = new URL('https://cloudflare-dns.com/dns-query');
      url.searchParams.set('name', domain);
      url.searchParams.set('type', recordType.name);

      const answer = await transport.fetchJson(
        url,
        DNS_RESPONSE_SCHEMA,
        signal
          ? { headers: { accept: 'application/dns-json' }, signal }
          : {
              headers: { accept: 'application/dns-json' },
            },
      );
      if (answer.Status === 3) {
        continue;
      }
      if (answer.Status !== 0) {
        throw new Error(
          `DNS-over-HTTPS query for ${recordType.name} failed with status ${answer.Status}`,
        );
      }

      for (const row of answer.Answer ?? []) {
        if (row.type !== recordType.id) {
          continue;
        }

        if (recordType.name === 'TXT') {
          textRecords.push(row.data);
          continue;
        }

        const value = resolveRecordValue(recordType.name, row.data);
        if (value === undefined) {
          continue;
        }
        const type =
          recordType.name === 'A' || recordType.name === 'AAAA'
            ? 'ip'
            : 'domain';
        const entity = createEntity(type, value);
        discovered.set(`${entity.type}:${entity.value}`, entity);
        relations.push(
          relation(
            input,
            entity,
            recordType.name === 'A' || recordType.name === 'AAAA'
              ? 'resolves_to'
              : recordType.name === 'MX'
                ? 'mail_handled_by'
                : 'has_nameserver',
            this.name,
          ),
        );
      }
    }

    const entities = [...discovered.values()];
    const enrichedInput: Entity =
      textRecords.length > 0
        ? {
            ...input,
            meta: {
              ...input.meta,
              dns: {
                txt: [...new Set(textRecords)],
              },
            },
          }
        : input;

    return {
      entities: [enrichedInput, ...entities],
      relations: deduplicateRelations(relations),
    };
  }
}

function resolveRecordValue(
  recordType: (typeof RECORD_TYPES)[number]['name'],
  data: string,
): string | undefined {
  if (recordType === 'A' || recordType === 'AAAA') {
    return isValidIp(data) ? normalizeIp(data) : undefined;
  }

  const hostname =
    recordType === 'MX' ? data.trim().split(/\s+/, 2)[1] : data.trim();
  if (hostname === undefined) {
    return undefined;
  }

  try {
    return normalizeDomain(hostname);
  } catch (error) {
    if (error instanceof Error && error.message === 'Invalid domain') {
      return undefined;
    }
    throw error;
  }
}

function deduplicateRelations(
  relations: CollectorResult['relations'],
): CollectorResult['relations'] {
  return [
    ...new Map(
      relations.map((item) => [`${item.from}\0${item.to}\0${item.kind}`, item]),
    ).values(),
  ];
}
