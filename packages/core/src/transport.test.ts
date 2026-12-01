import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  JsonTransport,
  ResponseValidationError,
  TransportError,
} from './transport.js';

const options = {
  timeoutMs: 1_000,
  retries: 1,
  retryBaseDelayMs: 0,
};

describe('JsonTransport', () => {
  it('blocks non-HTTPS and non-allowlisted URLs before fetching', async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const transport = new JsonTransport(
      ['api.example.test'],
      options,
      fetchImpl,
    );

    await expect(
      transport.fetchJson(
        'http://api.example.test/data',
        z.object({ ok: z.boolean() }),
      ),
    ).rejects.toThrow(TransportError);
    await expect(
      transport.fetchJson(
        'https://other.example.test/data',
        z.object({ ok: z.boolean() }),
      ),
    ).rejects.toThrow('allowlisted host');
    await expect(
      transport.fetchJson(
        'https://api.example.test:8443/data',
        z.object({ ok: z.boolean() }),
      ),
    ).rejects.toThrow('allowlisted host');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('uses credential-free GET requests and rejects redirects', async () => {
    const fetchImpl: typeof fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );
    const transport = new JsonTransport(
      ['api.example.test'],
      options,
      fetchImpl,
    );

    await expect(
      transport.fetchJson(
        'https://api.example.test/data',
        z.object({ ok: z.boolean() }),
      ),
    ).resolves.toEqual({ ok: true });

    expect(fetchImpl).toHaveBeenCalledWith(
      new URL('https://api.example.test/data'),
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        mode: 'cors',
      }),
    );
  });

  it('uses the browser global fetch when no implementation is injected', async () => {
    const fetchStub = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchStub);

    try {
      const transport = new JsonTransport(['api.example.test'], options);

      await expect(
        transport.fetchJson(
          'https://api.example.test/data',
          z.object({ ok: z.boolean() }),
        ),
      ).resolves.toEqual({ ok: true });

      expect(fetchStub).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries transient server responses and validates the JSON body', async () => {
    const fetchImpl: typeof fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ count: 2 }), { status: 200 }),
      );
    const transport = new JsonTransport(
      ['api.example.test'],
      options,
      fetchImpl,
    );

    await expect(
      transport.fetchJson(
        'https://api.example.test/data',
        z.object({ count: z.number() }),
      ),
    ).resolves.toEqual({ count: 2 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('rejects JSON that does not match the supplied schema', async () => {
    const fetchImpl: typeof fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ count: 'two' })));
    const transport = new JsonTransport(
      ['api.example.test'],
      options,
      fetchImpl,
    );

    await expect(
      transport.fetchJson(
        'https://api.example.test/data',
        z.object({ count: z.number() }),
      ),
    ).rejects.toThrow(ResponseValidationError);
  });

  it('aborts requests that exceed the configured timeout', async () => {
    vi.useFakeTimers();
    const fetchImpl: typeof fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );
    const transport = new JsonTransport(
      ['api.example.test'],
      { ...options, timeoutMs: 25, retries: 0 },
      fetchImpl,
    );
    const request = transport.fetchJson(
      'https://api.example.test/data',
      z.object({ ok: z.boolean() }),
    );
    const assertion = expect(request).rejects.toThrow('Request timed out');

    await vi.advanceTimersByTimeAsync(25);
    await assertion;
  });

  it('keeps the timeout active while reading a stalled response body', async () => {
    vi.useFakeTimers();
    const fetchImpl: typeof fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        new Promise<Response>((resolve) => {
          let controller: ReadableStreamDefaultController<Uint8Array>;
          const body = new ReadableStream<Uint8Array>({
            start(streamController) {
              controller = streamController;
              streamController.enqueue(new TextEncoder().encode('{"ok":'));
            },
          });
          init?.signal?.addEventListener(
            'abort',
            () => {
              controller.error(new DOMException('Aborted', 'AbortError'));
            },
            { once: true },
          );
          resolve(new Response(body));
        }),
    );
    const transport = new JsonTransport(
      ['api.example.test'],
      { ...options, timeoutMs: 25, retries: 0 },
      fetchImpl,
    );
    const request = transport.fetchJson(
      'https://api.example.test/data',
      z.object({ ok: z.boolean() }),
    );
    const assertion = expect(request).rejects.toThrow('Request timed out');

    await vi.advanceTimersByTimeAsync(25);
    await assertion;
  });
});
