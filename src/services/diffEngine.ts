import type { Product } from "@prisma/client";
import { AvailabilityStatus, ProductEventType } from "../constants.js";
import type { ProductChangeEvent, ScrapedProduct } from "../types.js";

type ProductSnapshot = Pick<
  Product,
  | "id"
  | "storeId"
  | "externalId"
  | "name"
  | "url"
  | "price"
  | "currency"
  | "imageUrl"
  | "availabilityStatus"
  | "stockQuantity"
  | "category"
  | "rawHtmlHash"
>;

export function diffProduct(existing: ProductSnapshot | null, scraped: ScrapedProduct, productId: string): ProductChangeEvent[] {
  if (!existing) {
    return [
      {
        productId,
        storeId: scraped.storeId,
        eventType: ProductEventType.NEW_PRODUCT,
        oldValue: null,
        newValue: toPublicSnapshot(scraped),
        product: scraped
      }
    ];
  }

  const events: ProductChangeEvent[] = [];

  if (
    existing.availabilityStatus === AvailabilityStatus.OUT_OF_STOCK &&
    scraped.availabilityStatus === AvailabilityStatus.IN_STOCK
  ) {
    events.push(changeEvent(productId, scraped, ProductEventType.RESTOCK, "availabilityStatus", existing.availabilityStatus, scraped.availabilityStatus));
  }

  if (
    existing.availabilityStatus === AvailabilityStatus.IN_STOCK &&
    scraped.availabilityStatus === AvailabilityStatus.OUT_OF_STOCK
  ) {
    events.push(changeEvent(productId, scraped, ProductEventType.OUT_OF_STOCK, "availabilityStatus", existing.availabilityStatus, scraped.availabilityStatus));
  }

  if (existing.price !== scraped.price) {
    events.push(changeEvent(productId, scraped, ProductEventType.PRICE_CHANGE, "price", existing.price, scraped.price));
  }

  if (existing.stockQuantity !== scraped.stockQuantity) {
    events.push(
      changeEvent(productId, scraped, ProductEventType.STOCK_QUANTITY_CHANGE, "stockQuantity", existing.stockQuantity, scraped.stockQuantity)
    );
  }

  const knownFieldChanged =
    existing.name !== scraped.name ||
    existing.url !== scraped.url ||
    existing.currency !== scraped.currency ||
    existing.imageUrl !== scraped.imageUrl ||
    existing.category !== scraped.category ||
    existing.availabilityStatus !== scraped.availabilityStatus ||
    existing.price !== scraped.price ||
    existing.stockQuantity !== scraped.stockQuantity;

  if (existing.rawHtmlHash !== scraped.rawHtmlHash && events.length === 0 && !knownFieldChanged) {
    events.push(changeEvent(productId, scraped, ProductEventType.PRODUCT_UPDATED, "rawHtmlHash", existing.rawHtmlHash, scraped.rawHtmlHash));
  } else if (knownFieldChanged && events.length === 0) {
    events.push({
      productId,
      storeId: scraped.storeId,
      eventType: ProductEventType.PRODUCT_UPDATED,
      oldValue: toPublicSnapshot(existing),
      newValue: toPublicSnapshot(scraped),
      product: scraped
    });
  }

  return events;
}

export function hasProductChanged(existing: ProductSnapshot | null, scraped: ScrapedProduct): boolean {
  if (!existing) return true;
  return (
    existing.name !== scraped.name ||
    existing.url !== scraped.url ||
    existing.price !== scraped.price ||
    existing.currency !== scraped.currency ||
    existing.imageUrl !== scraped.imageUrl ||
    existing.availabilityStatus !== scraped.availabilityStatus ||
    existing.stockQuantity !== scraped.stockQuantity ||
    existing.category !== scraped.category ||
    existing.rawHtmlHash !== scraped.rawHtmlHash
  );
}

function changeEvent(
  productId: string,
  product: ScrapedProduct,
  eventType: ProductEventType,
  field: string,
  oldValue: unknown,
  newValue: unknown
): ProductChangeEvent {
  return {
    productId,
    storeId: product.storeId,
    eventType,
    oldValue: { [field]: oldValue },
    newValue: { [field]: newValue },
    product
  };
}

function toPublicSnapshot(product: ProductSnapshot | ScrapedProduct): Record<string, unknown> {
  return {
    name: product.name,
    url: product.url,
    price: product.price,
    currency: product.currency,
    imageUrl: product.imageUrl,
    availabilityStatus: product.availabilityStatus,
    stockQuantity: product.stockQuantity,
    category: product.category,
    rawHtmlHash: product.rawHtmlHash
  };
}
