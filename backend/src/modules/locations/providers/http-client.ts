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
        const bodyText = await response.text().catch(() => "");
        if (attempt < maxRetries && isRetryableStatus(response.status)) {
          await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
          continue;
        }
        // Never include URL query parameters or API keys in error messages
        throw new AppError(
          response.status >= 500 ? 502 : 400,
          "MAPPING_PROVIDER_ERROR",
          `${options.providerLabel} request failed (${response.status})${bodyText ? `: ${bodyText.slice(0, 200)}` : ""}`
        );
      }

      return (await response.json()) as T;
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

  const message =
    lastError instanceof Error ? lastError.message : "Mapping provider request timed out or failed";
  throw new AppError(
    502,
    "MAPPING_PROVIDER_UNAVAILABLE",
    `${options.providerLabel} unavailable: ${message}`
  );
}
