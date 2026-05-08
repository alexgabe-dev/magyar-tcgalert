import type { ScrapedProduct } from "../types.js";

export interface StoreAdapter {
  id: string;
  name: string;
  baseUrl: string;
  scan(): Promise<ScrapedProduct[]>;
}
