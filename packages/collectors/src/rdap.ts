import { normalizeDomain, type Entity } from '@trace/shared';
import type { Collector, CollectorResult } from '@trace/core';
import { z } from 'zod';
import { DEFAULT_RATE_LIMIT, DEFAULT_REQUEST_POLICY } from './shared.js';

const RDAP_HOSTS = [
  'rdap.verisign.com',
  'rdap.publicinterestregistry.org',
  'rdap.nominet.uk',
] as const;

const RDAP_RESPONSE_SCHEMA = z
  .object({
    objectClassName: z.literal('domain'),
    ldhName: z.string().optional(),
    handle: z.string().optional(),
    status: z.array(z.string()).optional(),
    events: z
      .array(
        z.object({
          eventAction: z.string(),
          eventDate: z.string().optional(),
        }),
      )
      .optional(),
  })
  .passthrough();

export const RDAP_COLLECTOR_NAME = 'rdap';

function createRdapUrl(domain: string): URL | undefined {
  const tld = domain.slice(domain.lastIndexOf('.') + 1);
  if (tld === 'com' || tld === 'net') {
    return new URL(
      `https://rdap.verisign.com/${tld}/v1/domain/${encodeURIComponent(domain)}`,
    );
  }
  if (tld === 'org') {
    return new URL(
      `https://rdap.publicinterestregistry.org/rdap/domain/${encodeURIComponent(domain)}`,
    );
  }
  if (tld === 'uk') {
    return new URL(
      `https://rdap.nominet.uk/uk/domain/${encodeURIComponent(domain)}`,
    );
  }
  return undefined;
}

export class RdapCollector implements Collector {
  readonly name = RDAP_COLLECTOR_NAME;
  readonly accepts = ['domain'] as const;
  readonly passive = true;
  readonly allowedHosts = RDAP_HOSTS;
  readonly rateLimit = DEFAULT_RATE_LIMIT;
  readonly requestPolicy = DEFAULT_REQUEST_POLICY;

  supports(input: Entity): boolean {
    if (input.type !== 'domain') {
      return false;
    }
    const domain = input.value.trim().toLowerCase().replace(/\.$/, '');
    const tld = domain.slice(domain.lastIndexOf('.') + 1);
    return ['com', 'net', 'org', 'uk'].includes(tld);
  }

  async run(
    input: Entity,
    { transport, signal }: Parameters<Collector['run']>[1],
  ): Promise<CollectorResult> {
    const domain = normalizeDomain(input.value);
    const url = createRdapUrl(domain);
    if (url === undefined) {
      throw new Error(
        'RDAP lookup supports only .com, .net, .org, and .uk domains',
      );
    }

    const record = await transport.fetchJson(
      url,
      RDAP_RESPONSE_SCHEMA,
      signal ? { signal } : {},
    );
    if (
      record.ldhName !== undefined &&
      normalizeDomain(record.ldhName) !== domain
    ) {
      throw new Error(
        'RDAP response domain did not match the requested domain',
      );
    }

    const enrichedInput: Entity = {
      ...input,
      meta: {
        ...input.meta,
        rdap: {
          ...(record.handle === undefined ? {} : { handle: record.handle }),
          ...(record.status === undefined ? {} : { status: record.status }),
          ...(record.events === undefined ? {} : { events: record.events }),
        },
      },
    };

    return { entities: [enrichedInput], relations: [] };
  }
}
