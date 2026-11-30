import { AppError } from "../../../common/errors/api-error.js";

export interface HttpFetchOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  retries?: number;
  providerLabel: string;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === "TimeoutError" || err.name === "AbortError") return true;
  const msg = err.message.toLowerCase();
  return msg.includes("timed out") || msg.includes("timeout") || msg.includes("aborted");
}

function mapHttpStatusToAppError(status: number, providerLabel: string): AppError {
  if (status === 401 || status === 403) {
    return new AppError(
      502,
      "MAPPING_PROVIDER_AUTH_ERROR",
      `${providerLabel} authentication failed. Please check server configuration.`
    );
  }
  if (status === 429) {
    return new AppError(
      503,
      "MAPPING_PROVIDER_RATE_LIMITED",
      `${providerLabel} rate limit or quota exceeded. Please try again shortly.`
    );
  }
  if (status >= 500) {
    return new AppError(
      502,
      "MAPPING_PROVIDER_UNAVAILABLE",
      `${providerLabel} is temporarily unavailable (${status}).`
    );
  }
  return new AppError(
    400,
    "MAPPING_PROVIDER_ERROR",
    `${providerLabel} could not process this location request (${status}).`
  );
}

export async function fetchProviderJson<T>(
  url: string,
  options: HttpFetchOptions
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRetries = options.retries ?? 1;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const init: RequestInit = {
        method: options.method ?? "GET",
        signal: AbortSignal.timeout(timeoutMs),
      };
      if (options.headers !== undefined) {
        init.headers = options.headers;
      }
      if (options.body !== undefined) {
        init.body = options.body;
      }

      const response = await fetch(url, init);

      if (!response.ok) {
        await response.text().catch(() => "");
        if (attempt < maxRetries && isRetryableStatus(response.status)) {
          await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
          continue;
        }
        // Never include URL query parameters, API keys, or raw provider response bodies in error messages
        throw mapHttpStatusToAppError(response.status, options.providerLabel);
      }

      try {
        return (await response.json()) as T;
      } catch {
        throw new AppError(
          502,
          "MAPPING_PROVIDER_INVALID_RESPONSE",
          `${options.providerLabel} returned a malformed response.`
        );
      }
    } catch (err) {
      lastError = err;
      if (err instanceof AppError) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
        continue;
      }
    }
  }

  if (isTimeoutError(lastError)) {
    throw new AppError(
      504,
      "MAPPING_PROVIDER_TIMEOUT",
      `${options.providerLabel} request timed out. Please try again.`
    );
  }

  throw new AppError(
    502,
    "MAPPING_PROVIDER_UNAVAILABLE",
    `${options.providerLabel} is temporarily unavailable.`
  );
}
