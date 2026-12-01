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

export class TransportError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number, options?: ErrorOptions) {
    super(message, options);
    this.name = 'TransportError';
    this.status = status;
  }
}

export class ResponseValidationError extends TransportError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, undefined, options);
    this.name = 'ResponseValidationError';
  }
}

function abortError(signal: AbortSignal): unknown {
  return (
    signal.reason ?? new DOMException('The operation was aborted', 'AbortError')
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function validateAllowedHost(host: string): string {
  const normalizedHost = host.toLowerCase();
  let parsed: URL;

  try {
    parsed = new URL(`https://${normalizedHost}`);
  } catch (error) {
    throw new Error(`Invalid allowlisted host "${host}"`, { cause: error });
  }

  if (
    parsed.hostname !== normalizedHost ||
    parsed.port.length > 0 ||
    parsed.pathname !== '/' ||
    parsed.username.length > 0 ||
    parsed.password.length > 0
  ) {
    throw new Error(`Invalid allowlisted host "${host}"`);
  }

  return normalizedHost;
}

function waitForRetry(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(abortError(signal));
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(
        signal ? abortError(signal) : new DOMException('Aborted', 'AbortError'),
      );
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function retryDelay(
  response: Response,
  attempt: number,
  baseDelayMs: number,
): number {
  const retryAfter = response.headers.get('Retry-After');
  if (retryAfter !== null) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 30_000);
    }

    const timestamp = Date.parse(retryAfter);
    if (Number.isFinite(timestamp)) {
      return Math.min(Math.max(0, timestamp - Date.now()), 30_000);
    }
  }

  return Math.min(baseDelayMs * 2 ** attempt, 30_000);
}

interface FetchAttempt {
  readonly response: Response;
  readonly payload?: unknown;
  readonly bodyError?: unknown;
}

export class JsonTransport {
  private readonly allowedHosts: ReadonlySet<string>;
  private readonly fetchImpl: typeof fetch;

  constructor(
    allowedHosts: readonly string[],
    private readonly options: TransportOptions,
    fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {
    if (allowedHosts.length === 0) {
      throw new Error('At least one allowlisted host is required');
    }
    if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs <= 0) {
      throw new Error('Transport timeout must be a positive safe integer');
    }
    if (!Number.isSafeInteger(options.retries) || options.retries < 0) {
      throw new Error('Transport retries must be a non-negative integer');
    }
    if (
      !Number.isSafeInteger(options.retryBaseDelayMs) ||
      options.retryBaseDelayMs < 0
    ) {
      throw new Error('Transport retry delay must be a non-negative integer');
    }

    this.allowedHosts = new Set(allowedHosts.map(validateAllowedHost));
    this.fetchImpl = fetchImpl;
  }

  async fetchJson<T>(
    target: string | URL,
    schema: z.ZodType<T>,
    options: FetchJsonOptions = {},
  ): Promise<T> {
    const url = this.validateUrl(target);
    let attemptResult: FetchAttempt | undefined;

    for (let attempt = 0; attempt <= this.options.retries; attempt += 1) {
      if (options.signal?.aborted) {
        throw abortError(options.signal);
      }

      try {
        attemptResult = await this.fetchWithTimeout(
          url,
          options,
          async (response) => {
            if (!response.ok) {
              await response.arrayBuffer();
              return { response };
            }

            try {
              return { response, payload: await response.json() };
            } catch (error) {
              if (options.signal?.aborted || isAbortError(error)) {
                throw error;
              }
              return { response, bodyError: error };
            }
          },
        );
      } catch (error) {
        if (options.signal?.aborted || isAbortError(error)) {
          throw error;
        }
        if (attempt === this.options.retries) {
          throw error;
        }
        await waitForRetry(
          Math.min(this.options.retryBaseDelayMs * 2 ** attempt, 30_000),
          options.signal,
        );
        continue;
      }

      if (
        (attemptResult.response.status === 429 ||
          attemptResult.response.status >= 500) &&
        attempt < this.options.retries
      ) {
        await waitForRetry(
          retryDelay(
            attemptResult.response,
            attempt,
            this.options.retryBaseDelayMs,
          ),
          options.signal,
        );
        continue;
      }

      break;
    }

    if (attemptResult === undefined) {
      throw new TransportError('Request did not produce a response');
    }
    if (!attemptResult.response.ok) {
      throw new TransportError(
        `Request failed with status ${attemptResult.response.status}`,
        attemptResult.response.status,
      );
    }
    if (attemptResult.bodyError !== undefined) {
      throw new TransportError('Response was not valid JSON', undefined, {
        cause: attemptResult.bodyError,
      });
    }

    const parsed = schema.safeParse(attemptResult.payload);
    if (!parsed.success) {
      throw new ResponseValidationError(
        `Response did not match the expected schema: ${parsed.error.message}`,
      );
    }

    return parsed.data;
  }

  private validateUrl(target: string | URL): URL {
    let url: URL;
    try {
      url = new URL(target);
    } catch (error) {
      throw new TransportError('Request URL is invalid', undefined, {
        cause: error,
      });
    }

    if (
      url.protocol !== 'https:' ||
      url.port.length > 0 ||
      url.username.length > 0 ||
      url.password.length > 0 ||
      !this.allowedHosts.has(url.hostname.toLowerCase())
    ) {
      throw new TransportError(
        'Request URL must use HTTPS and an allowlisted host',
      );
    }

    return url;
  }

  private async fetchWithTimeout(
    url: URL,
    options: FetchJsonOptions,
    consumeResponse: (response: Response) => Promise<FetchAttempt>,
  ): Promise<FetchAttempt> {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.options.timeoutMs);
    const onAbort = (): void => controller.abort(options.signal?.reason);

    if (options.signal?.aborted) {
      clearTimeout(timeout);
      throw abortError(options.signal);
    }
    options.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const requestInit: RequestInit = {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
        ...(options.headers === undefined ? {} : { headers: options.headers }),
      };
      const response = await this.fetchImpl(url, requestInit);
      return await consumeResponse(response);
    } catch (error) {
      if (options.signal?.aborted) {
        throw abortError(options.signal);
      }
      if (timedOut) {
        throw new TransportError('Request timed out', undefined, {
          cause: error,
        });
      }
      throw new TransportError('Network request failed', undefined, {
        cause: error,
      });
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', onAbort);
    }
  }
}
