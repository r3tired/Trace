import { describe, expect, it, vi } from 'vitest';
import { JsonTransport } from '@trace/core';
import type { Entity } from '@trace/shared';
import {
  CrtShCollector,
  DnsOverHttpsCollector,
  RdapCollector,
} from './index.js';

const requestPolicy = {
  timeoutMs: 1_000,
  retries: 0,
  retryBaseDelayMs: 0,
};

const domain: Entity = {
  id: 'seed-domain',
  type: 'domain',
  value: 'example.com',
};

function createTransport(host: string, fetchImpl: typeof fetch): JsonTransport {
  return new JsonTransport([host], requestPolicy, fetchImpl);
}

describe('DNS-over-HTTPS collector', () => {
  it('collects A, AAAA, MX, NS, and TXT answers through the allowlisted transport', async () => {
    const recordData: Record<string, Array<{ type: number; data: string }>> = {
      A: [{ type: 1, data: '192.0.2.1' }],
      AAAA: [{ type: 28, data: '2001:db8::1' }],
      MX: [{ type: 15, data: '10 mail.example.com.' }],
      NS: [{ type: 2, data: 'ns1.example.com.' }],
      TXT: [{ type: 16, data: '"v=spf1 -all"' }],
    };
    const fetchImpl: typeof fetch = vi.fn(async (input) => {
      const requestUrl = new URL(input.toString());
      const answers = recordData[requestUrl.searchParams.get('type') ?? ''];
      return Response.json({
        Status: 0,
        Answer: answers?.map((answer) => ({
          ...answer,
          name: 'example.com.',
        })),
      });
    });
    const collector = new DnsOverHttpsCollector();

    const result = await collector.run(domain, {
      transport: createTransport('cloudflare-dns.com', fetchImpl),
    });

    expect(fetchImpl).toHaveBeenCalledTimes(5);
    expect(result.entities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'ip', value: '192.0.2.1' }),
        expect.objectContaining({ type: 'ip', value: '2001:db8::1' }),
        expect.objectContaining({ type: 'domain', value: 'mail.example.com' }),
        expect.objectContaining({ type: 'domain', value: 'ns1.example.com' }),
        expect.objectContaining({
          id: domain.id,
          meta: { dns: { txt: ['"v=spf1 -all"'] } },
        }),
      ]),
    );
    expect(result.relations.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining([
        'resolves_to',
        'mail_handled_by',
        'has_nameserver',
      ]),
    );
  });

  it('rejects invalid domain inputs before making requests', async () => {
    const fetchImpl: typeof fetch = vi.fn();
    const collector = new DnsOverHttpsCollector();

    await expect(
      collector.run(
        { ...domain, value: 'localhost' },
        { transport: createTransport('cloudflare-dns.com', fetchImpl) },
      ),
    ).rejects.toThrow('Invalid domain');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('treats NXDOMAIN responses as empty answers', async () => {
    const fetchImpl: typeof fetch = vi.fn(async () =>
      Response.json({ Status: 3 }),
    );

    await expect(
      new DnsOverHttpsCollector().run(domain, {
        transport: createTransport('cloudflare-dns.com', fetchImpl),
      }),
    ).resolves.toEqual({ entities: [domain], relations: [] });
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('surfaces DNS response errors instead of treating them as empty records', async () => {
    const fetchImpl: typeof fetch = vi.fn(async () =>
      Response.json({ Status: 2 }),
    );

    await expect(
      new DnsOverHttpsCollector().run(domain, {
        transport: createTransport('cloudflare-dns.com', fetchImpl),
      }),
    ).rejects.toThrow('failed with status 2');
  });
});

describe('RDAP collector', () => {
  it('queries a verified TLD-specific host and enriches the domain entity', async () => {
    const fetchImpl: typeof fetch = vi.fn(async () =>
      Response.json({
        objectClassName: 'domain',
        ldhName: 'EXAMPLE.COM',
        handle: 'example-handle',
        status: ['active'],
        events: [{ eventAction: 'registration', eventDate: '2020-01-01' }],
      }),
    );
    const collector = new RdapCollector();

    const result = await collector.run(domain, {
      transport: createTransport('rdap.verisign.com', fetchImpl),
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      new URL('https://rdap.verisign.com/com/v1/domain/example.com'),
      expect.any(Object),
    );
    expect(result.entities).toEqual([
      expect.objectContaining({
        id: domain.id,
        meta: {
          rdap: {
            handle: 'example-handle',
            status: ['active'],
            events: [{ eventAction: 'registration', eventDate: '2020-01-01' }],
          },
        },
      }),
    ]);
    expect(result.relations).toEqual([]);
  });

  it('skips domains whose TLD has no verified allowlisted RDAP host', () => {
    const collector = new RdapCollector();

    expect(collector.supports({ ...domain, value: 'example.xyz' })).toBe(false);
    expect(collector.supports({ ...domain, value: 'example.org' })).toBe(true);
  });

  it('rejects a response for a different domain', async () => {
    const fetchImpl: typeof fetch = vi.fn(async () =>
      Response.json({
        objectClassName: 'domain',
        ldhName: 'OTHER.COM',
      }),
    );

    await expect(
      new RdapCollector().run(domain, {
        transport: createTransport('rdap.verisign.com', fetchImpl),
      }),
    ).rejects.toThrow('did not match');
  });
});

describe('crt.sh collector', () => {
  it('normalizes and filters returned names to subdomains of the seed', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json([
        {
          name_value: '*.www.example.com\napi.example.com',
          entry_timestamp: '2024-01-01T00:00:00Z',
        },
        { name_value: 'example.com' },
        { name_value: 'example.com.attacker.test' },
        { name_value: 'invalid..example.com' },
        { name_value: 'API.EXAMPLE.COM' },
      ]),
    );

    const result = await new CrtShCollector().run(domain, {
      transport: createTransport('crt.sh', fetchImpl),
    });

    const requestUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(requestUrl.searchParams.get('q')).toBe('%.example.com');
    expect(requestUrl.searchParams.get('output')).toBe('json');
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.objectContaining({
        hostname: 'crt.sh',
        searchParams: expect.any(URLSearchParams),
      }),
      expect.any(Object),
    );
    expect(result.entities.map(({ value }) => value)).toEqual([
      'www.example.com',
      'api.example.com',
    ]);
    expect(result.relations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          from: domain.id,
          kind: 'subdomain_of',
          source: 'crt.sh',
        }),
      ]),
    );
    expect(result.relations).toHaveLength(2);
  });
});
