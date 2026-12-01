import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { JsonTransport, ResponseValidationError, TransportError, } from './transport.js';
const options = {
    timeoutMs: 1_000,
    retries: 1,
    retryBaseDelayMs: 0,
};
describe('JsonTransport', () => {
    it('blocks non-HTTPS and non-allowlisted URLs before fetching', async () => {
        const fetchImpl = vi.fn();
        const transport = new JsonTransport(['api.example.test'], options, fetchImpl);
        await expect(transport.fetchJson('http://api.example.test/data', z.object({ ok: z.boolean() }))).rejects.toThrow(TransportError);
        await expect(transport.fetchJson('https://other.example.test/data', z.object({ ok: z.boolean() }))).rejects.toThrow('allowlisted host');
        await expect(transport.fetchJson('https://api.example.test:8443/data', z.object({ ok: z.boolean() }))).rejects.toThrow('allowlisted host');
        expect(fetchImpl).not.toHaveBeenCalled();
    });
    it('uses credential-free GET requests and rejects redirects', async () => {
        const fetchImpl = vi
            .fn()
            .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        const transport = new JsonTransport(['api.example.test'], options, fetchImpl);
        await expect(transport.fetchJson('https://api.example.test/data', z.object({ ok: z.boolean() }))).resolves.toEqual({ ok: true });
        expect(fetchImpl).toHaveBeenCalledWith(new URL('https://api.example.test/data'), expect.objectContaining({
            method: 'GET',
            credentials: 'omit',
            redirect: 'error',
            mode: 'cors',
        }));
    });
    it('retries transient server responses and validates the JSON body', async () => {
        const fetchImpl = vi
            .fn()
            .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
            .mockResolvedValueOnce(new Response(JSON.stringify({ count: 2 }), { status: 200 }));
        const transport = new JsonTransport(['api.example.test'], options, fetchImpl);
        await expect(transport.fetchJson('https://api.example.test/data', z.object({ count: z.number() }))).resolves.toEqual({ count: 2 });
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });
    it('rejects JSON that does not match the supplied schema', async () => {
        const fetchImpl = vi
            .fn()
            .mockResolvedValue(new Response(JSON.stringify({ count: 'two' })));
        const transport = new JsonTransport(['api.example.test'], options, fetchImpl);
        await expect(transport.fetchJson('https://api.example.test/data', z.object({ count: z.number() }))).rejects.toThrow(ResponseValidationError);
    });
    it('aborts requests that exceed the configured timeout', async () => {
        vi.useFakeTimers();
        const fetchImpl = vi.fn((_input, init) => new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
                reject(new DOMException('Aborted', 'AbortError'));
            });
        }));
        const transport = new JsonTransport(['api.example.test'], { ...options, timeoutMs: 25, retries: 0 }, fetchImpl);
        const request = transport.fetchJson('https://api.example.test/data', z.object({ ok: z.boolean() }));
        const assertion = expect(request).rejects.toThrow('Request timed out');
        await vi.advanceTimersByTimeAsync(25);
        await assertion;
    });
});
//# sourceMappingURL=transport.test.js.map