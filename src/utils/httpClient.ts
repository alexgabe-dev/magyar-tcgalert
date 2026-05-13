import axios, { type AxiosError, type AxiosInstance } from "axios";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { sleep } from "./sleep.js";

export class HttpClient {
  private readonly client: AxiosInstance;
  private lastRequestAt = 0;

  constructor(private readonly storeId: string, baseURL?: string) {
    this.client = axios.create({
      baseURL,
      timeout: config.requestTimeoutMs,
      headers: {
        "User-Agent": config.userAgent,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "hu-HU,hu;q=0.9,en;q=0.7"
      },
      validateStatus: (status) => status >= 200 && status < 400
    });
  }

  async getText(url: string): Promise<string> {
    await this.waitForRateLimit();
    let attempt = 0;
    let lastError: unknown;

    while (attempt <= config.requestRetries) {
      try {
        const response = await this.client.get<string>(url, { responseType: "text" });
        return response.data;
      } catch (error) {
        lastError = error;
        if (attempt === config.requestRetries) break;
        const delay = Math.min(30000, 500 * 2 ** attempt);
        logger.warn({ storeId: this.storeId, url, attempt: attempt + 1, delay, err: serializeHttpError(error) }, "HTTP request failed, retrying");
        await sleep(delay);
      }
      attempt += 1;
    }

    throw lastError instanceof Error ? lastError : new Error(`HTTP request failed for ${url}`);
  }

  private async waitForRateLimit(): Promise<void> {
    const elapsed = Date.now() - this.lastRequestAt;
    const waitMs = Math.max(0, config.requestMinDelayMs - elapsed);
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    this.lastRequestAt = Date.now();
  }
}

export function serializeHttpError(error: unknown): Record<string, unknown> {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError;
    return {
      name: axiosError.name,
      message: axiosError.message,
      code: axiosError.code,
      status: axiosError.response?.status,
      statusText: axiosError.response?.statusText,
      cfMitigated: axiosError.response?.headers?.["cf-mitigated"]
    };
  }

  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message
    };
  }

  return { message: String(error) };
}
