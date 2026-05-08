import type { AvailabilityStatus, ProductEventType } from "./constants.js";

export interface ScrapedProduct {
  storeId: string;
  externalId: string;
  name: string;
  url: string;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  availabilityStatus: AvailabilityStatus;
  stockQuantity: number | null;
  category: string | null;
  rawHtmlHash: string;
  scrapedAt: Date;
}

export interface ProductChangeEvent {
  productId: string;
  storeId: string;
  eventType: ProductEventType;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  product: ScrapedProduct;
}
