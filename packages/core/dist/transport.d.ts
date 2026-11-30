import { z } from 'zod';
export interface TransportOptions {
    readonly timeoutMs: number;
    readonly retries: number;
    readonly retryBaseDelayMs: number;
}
export interface FetchJsonOptions {
    readonly headers?: HeadersInit;
    readonly signal?: AbortSignal;
}
export declare class TransportError extends Error {
    readonly status: number | undefined;
    constructor(message: string, status?: number, options?: ErrorOptions);
}
export declare class ResponseValidationError extends TransportError {
    constructor(message: string, options?: ErrorOptions);
}
export declare class JsonTransport {
    private readonly options;
    private readonly allowedHosts;
    private readonly fetchImpl;
    constructor(allowedHosts: readonly string[], options: TransportOptions, fetchImpl?: typeof fetch);
    fetchJson<T>(target: string | URL, schema: z.ZodType<T>, options?: FetchJsonOptions): Promise<T>;
    private validateUrl;
    private fetchWithTimeout;
}
//# sourceMappingURL=transport.d.ts.map